use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::repository::{self, RemoteEvent, SyncTarget};
use crate::database::{Error, Result};
use crate::events::model::EventInput;
use crate::providers::{ProviderResolver, StoredMutation, StoredMutationV1};

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictResolution {
    KeepLocal,
    #[serde(alias = "useGoogle")]
    UseRemote,
    KeepBoth,
    Retry,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictKind {
    UpdatedOnBoth,
    LocalUpdateRemoteDelete,
    LocalDeleteRemoteUpdate,
    DeletedOnBoth,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictState {
    Open,
    Queued,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSummary {
    pub id: String,
    pub revision: String,
    pub account_id: String,
    pub account_email: String,
    pub calendar_id: String,
    pub calendar_name: String,
    pub title: String,
    pub kind: ConflictKind,
    pub state: ConflictState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictEvent {
    pub title: String,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub location: Option<String>,
    pub description: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictDetails {
    pub summary: ConflictSummary,
    pub local: Option<ConflictEvent>,
    pub remote: Option<ConflictEvent>,
    pub local_deleted: bool,
    pub remote_deleted: bool,
    pub can_keep_local: bool,
    pub can_use_google: bool,
    pub can_use_remote: bool,
    pub can_keep_both: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LocalVersion {
    content: EventInput,
    deleted: bool,
}

#[derive(Clone, Debug)]
pub(crate) struct ConflictRecord {
    pub id: String,
    pub account_id: String,
    pub calendar_id: String,
    pub event_id: String,
    pub revision: String,
    pub event_updated_at: String,
    pub remote_etag: Option<String>,
    pub local_value: String,
    pub remote_value: Option<String>,
    pub provider_calendar_id: String,
    pub provider: String,
    pub access_level: String,
    pub account_status: String,
    pub provider_event_id: Option<String>,
    pub outbox_id: Option<String>,
    pub resolution_status: String,
}

pub(crate) fn list(
    connection: &Connection,
    account_id: Option<&str>,
    providers: &dyn ProviderResolver,
) -> Result<Vec<ConflictDetails>> {
    if account_id.is_some_and(|id| id.is_empty() || id.len() > 64) {
        return Err(Error::Invalid("Invalid account identifier."));
    }
    let records = query_records(connection, account_id)?;
    records
        .into_iter()
        .map(|record| details(connection, record, providers))
        .collect()
}

pub(crate) fn get(
    connection: &Connection,
    id: &str,
    providers: &dyn ProviderResolver,
) -> Result<ConflictDetails> {
    validate_id(id)?;
    let record = query_record(connection, id)?.ok_or(Error::NotFound)?;
    details(connection, record, providers)
}

pub(crate) fn load_for_resolution(
    connection: &Connection,
    id: &str,
    revision: &str,
) -> Result<ConflictRecord> {
    validate_id(id)?;
    if revision.is_empty() || revision.len() > 64 {
        return Err(Error::Invalid("Invalid conflict revision."));
    }
    let record = query_record(connection, id)?.ok_or(Error::NotFound)?;
    if record.revision != revision {
        return Err(Error::Conflict);
    }
    if record.resolution_status == "queued" {
        return Err(Error::Busy);
    }
    Ok(record)
}

pub(crate) fn apply(
    connection: &mut Connection,
    record: &ConflictRecord,
    revision: &str,
    resolution: ConflictResolution,
    remote: Option<&RemoteEvent>,
) -> Result<bool> {
    let transaction = connection.transaction()?;
    let current: Option<(String, String, String)> = transaction
        .query_row(
            "SELECT f.revision, e.updated_at, f.resolution_status FROM sync_conflicts f
         JOIN events e ON e.id = f.event_id WHERE f.id = ?1",
            [&record.id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    let Some((current_revision, event_revision, state)) = current else {
        return Err(Error::NotFound);
    };
    if current_revision != revision || event_revision != record.event_updated_at {
        return Err(Error::Conflict);
    }
    if state == "queued" && !matches!(resolution, ConflictResolution::Retry) {
        return Err(Error::Busy);
    }

    let local: LocalVersion =
        serde_json::from_str(&record.local_value).map_err(|_| Error::Storage)?;
    let writable = matches!(record.access_level.as_str(), "owner" | "writer");
    let remote = remote.filter(|event| !event.deleted);
    let target = SyncTarget {
        account_id: record.account_id.clone(),
        calendar_id: record.calendar_id.clone(),
        provider_calendar_id: record.provider_calendar_id.clone(),
        provider: record.provider.clone(),
        access_level: record.access_level.clone(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };

    let changed = match resolution {
        ConflictResolution::Retry => {
            if state != "failed" {
                return Err(Error::Conflict);
            }
            let retried = transaction.execute(
                "UPDATE sync_outbox SET status = 'pending', retry_after = NULL, updated_at = ?2
                 WHERE event_id = (SELECT resolution_event_id FROM sync_conflicts WHERE id = ?1)
                 AND status = 'failed'",
                params![record.id, repository::now()],
            )?;
            if retried != 1 {
                return Err(Error::Conflict);
            }
            transaction.execute(
                "UPDATE sync_conflicts SET resolution_status = 'queued', revision = ?2, updated_at = ?3 WHERE id = ?1",
                params![record.id, Uuid::new_v4().to_string(), repository::now()],
            )?;
            false
        }
        ConflictResolution::UseRemote => {
            if let Some(remote) = remote {
                let content = remote.content.as_ref().ok_or(Error::Conflict)?;
                repository::update_event(
                    &transaction,
                    &target,
                    0,
                    &record.event_id,
                    content,
                    remote,
                )?;
            } else {
                transaction.execute(
                    "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
                    params![record.event_id, repository::now()],
                )?;
            }
            delete_pending(&transaction, record)?;
            transaction.execute("DELETE FROM sync_conflicts WHERE id = ?1", [&record.id])?;
            true
        }
        ConflictResolution::KeepLocal => {
            if !writable {
                return Err(Error::Invalid("This calendar is read-only."));
            }
            if local.deleted && remote.is_none() {
                delete_pending(&transaction, record)?;
                transaction.execute("DELETE FROM sync_conflicts WHERE id = ?1", [&record.id])?;
                transaction.commit()?;
                return Ok(false);
            }
            queue_local(&transaction, record, &local, remote)?;
            transaction.execute(
                "UPDATE sync_conflicts SET resolution_status = 'queued', resolution_event_id = ?2,
                 revision = ?3, updated_at = ?4 WHERE id = ?1",
                params![
                    record.id,
                    record.event_id,
                    Uuid::new_v4().to_string(),
                    repository::now()
                ],
            )?;
            false
        }
        ConflictResolution::KeepBoth => {
            if !writable {
                return Err(Error::Invalid("This calendar is read-only."));
            }
            let Some(remote) = remote else {
                return Err(Error::Invalid(
                    "Keeping both requires two existing event versions.",
                ));
            };
            let content = remote.content.as_ref().ok_or(Error::Conflict)?;
            repository::update_event(&transaction, &target, 0, &record.event_id, content, remote)?;
            delete_pending(&transaction, record)?;
            let copy = crate::events::repository::create_copy(
                &transaction,
                &record.calendar_id,
                local.content,
            )?;
            transaction.execute(
                "UPDATE sync_conflicts SET resolution_status = 'queued', resolution_event_id = ?2,
                 revision = ?3, updated_at = ?4 WHERE id = ?1",
                params![
                    record.id,
                    copy.id,
                    Uuid::new_v4().to_string(),
                    repository::now()
                ],
            )?;
            true
        }
    };
    transaction.commit()?;
    Ok(changed)
}

pub(crate) fn refresh(
    connection: &mut Connection,
    record: &ConflictRecord,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let target = SyncTarget {
        account_id: record.account_id.clone(),
        calendar_id: record.calendar_id.clone(),
        provider_calendar_id: record.provider_calendar_id.clone(),
        provider: record.provider.clone(),
        access_level: record.access_level.clone(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };
    let etag = remote.and_then(|event| event.etag.clone());
    repository::record_conflict(&transaction, &target, &record.event_id, remote, &etag)?;
    transaction.commit()?;
    Ok(())
}

fn delete_pending(transaction: &Transaction<'_>, record: &ConflictRecord) -> Result<()> {
    transaction.execute(
        "DELETE FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![record.account_id, record.calendar_id, record.event_id],
    )?;
    Ok(())
}

fn queue_local(
    transaction: &Transaction<'_>,
    record: &ConflictRecord,
    local: &LocalVersion,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let operation = if local.deleted {
        "delete"
    } else if remote.is_some() {
        "update"
    } else {
        "create"
    };
    let provider_id = if operation == "create" {
        Uuid::parse_str(&record.event_id)
            .map_err(|_| Error::Invalid("Invalid event identifier."))?
            .simple()
            .to_string()
    } else {
        remote
            .map(|event| event.provider_event_id.clone())
            .or_else(|| record.provider_event_id.clone())
            .ok_or(Error::Conflict)?
    };
    if operation == "create" {
        transaction.execute(
            "UPDATE external_event_links SET provider_event_id = ?4, etag = NULL
             WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
            params![
                record.account_id,
                record.calendar_id,
                record.event_id,
                provider_id
            ],
        )?;
    }
    let mutation = if operation == "delete" {
        StoredMutation::encode(StoredMutationV1::Delete {
            provider_event_id: Some(provider_id),
        })
        .map_err(|_| Error::Storage)?
    } else {
        StoredMutation::encode(StoredMutationV1::Upsert {
            event: local.content.clone(),
        })
        .map_err(|_| Error::Storage)?
    };
    let outbox_id = record
        .outbox_id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    transaction.execute(
        "DELETE FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3 AND id != ?4",
        params![record.account_id, record.calendar_id, record.event_id, outbox_id],
    )?;
    transaction.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag,
         mutation, status, attempt_count, retry_after, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', 0, NULL, ?8, ?8)
         ON CONFLICT(id) DO UPDATE SET operation = excluded.operation, base_etag = excluded.base_etag,
         mutation = excluded.mutation, status = 'pending', retry_after = NULL, updated_at = excluded.updated_at",
        params![outbox_id, record.account_id, record.calendar_id, record.event_id, operation,
            remote.and_then(|event| event.etag.as_deref()), mutation, repository::now()],
    )?;
    Ok(())
}

fn validate_id(id: &str) -> Result<()> {
    if Uuid::parse_str(id).is_err() {
        return Err(Error::Invalid("Invalid conflict identifier."));
    }
    Ok(())
}

fn query_records(connection: &Connection, account_id: Option<&str>) -> Result<Vec<ConflictRecord>> {
    let mut statement = connection.prepare(QUERY)?;
    statement
        .query_map(params![account_id, None::<&str>], read_record)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(Into::into)
}

fn query_record(connection: &Connection, id: &str) -> Result<Option<ConflictRecord>> {
    connection
        .query_row(QUERY, params![Some(""), Some(id)], read_record)
        .optional()
        .map_err(Into::into)
}

const QUERY: &str = "SELECT f.id, f.account_id, f.calendar_id, f.event_id, f.revision,
 e.updated_at, f.remote_etag, f.local_value, f.remote_value, c.provider_calendar_id,
 c.access_level, a.status, l.provider_event_id,
 (SELECT o.id FROM sync_outbox o WHERE o.account_id = f.account_id AND o.calendar_id = f.calendar_id
  AND o.event_id = f.event_id ORDER BY o.created_at LIMIT 1), a.email, c.name, f.resolution_status
 , c.source
 FROM sync_conflicts f JOIN events e ON e.id = f.event_id
 JOIN calendars c ON c.id = f.calendar_id JOIN accounts a ON a.id = f.account_id
 LEFT JOIN external_event_links l ON l.event_id = f.event_id
 WHERE (?1 IS NULL OR ?1 = '' OR f.account_id = ?1) AND (?2 IS NULL OR f.id = ?2)
 ORDER BY f.updated_at DESC LIMIT 500";

fn read_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<ConflictRecord> {
    Ok(ConflictRecord {
        id: row.get(0)?,
        account_id: row.get(1)?,
        calendar_id: row.get(2)?,
        event_id: row.get(3)?,
        revision: row.get(4)?,
        event_updated_at: row.get(5)?,
        remote_etag: row.get(6)?,
        local_value: row.get(7)?,
        remote_value: row.get(8)?,
        provider_calendar_id: row.get(9)?,
        access_level: row.get(10)?,
        account_status: row.get(11)?,
        provider_event_id: row.get(12)?,
        outbox_id: row.get(13)?,
        resolution_status: row.get(16)?,
        provider: row.get(17)?,
    })
}

fn details(
    connection: &Connection,
    record: ConflictRecord,
    providers: &dyn ProviderResolver,
) -> Result<ConflictDetails> {
    let (email, calendar_name, state): (String, String, String) = connection.query_row(
        "SELECT a.email, c.name, f.resolution_status FROM sync_conflicts f
         JOIN accounts a ON a.id = f.account_id JOIN calendars c ON c.id = f.calendar_id WHERE f.id = ?1",
        [&record.id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let local: LocalVersion =
        serde_json::from_str(&record.local_value).map_err(|_| Error::Storage)?;
    let identity = repository::account_identity(connection, &record.account_id)?;
    let provider = providers
        .resolve(&identity)
        .map_err(|_| Error::Invalid("Calendar provider is unavailable for this account."))?;
    let remote_mapped = record
        .remote_value
        .as_deref()
        .map(|raw| {
            let mapped = provider
                .decode_event_snapshot(raw)
                .map_err(|_| Error::Invalid("Calendar event data could not be inspected."))?;
            Ok::<_, Error>((mapped.event.map(ConflictEvent::from), mapped.deleted))
        })
        .transpose()?;
    let remote = remote_mapped.as_ref().and_then(|(event, _)| event.clone());
    let remote_deleted = remote_mapped.is_none_or(|(_, deleted)| deleted);
    let kind = match (local.deleted, remote_deleted) {
        (false, false) => ConflictKind::UpdatedOnBoth,
        (false, true) => ConflictKind::LocalUpdateRemoteDelete,
        (true, false) => ConflictKind::LocalDeleteRemoteUpdate,
        (true, true) => ConflictKind::DeletedOnBoth,
    };
    let writable = matches!(record.access_level.as_str(), "owner" | "writer")
        && matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        );
    Ok(ConflictDetails {
        summary: ConflictSummary {
            id: record.id,
            revision: record.revision,
            account_id: record.account_id,
            account_email: email,
            calendar_id: record.calendar_id,
            calendar_name,
            title: if local.content.title.trim().is_empty() {
                "(No title)".to_owned()
            } else {
                local.content.title.clone()
            },
            kind,
            state: match state.as_str() {
                "queued" => ConflictState::Queued,
                "failed" => ConflictState::Failed,
                _ => ConflictState::Open,
            },
        },
        local: (!local.deleted).then(|| ConflictEvent::from(local.content)),
        remote,
        local_deleted: local.deleted,
        remote_deleted,
        can_keep_local: writable,
        can_use_google: matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        ),
        can_use_remote: matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        ),
        can_keep_both: writable && !local.deleted && !remote_deleted,
    })
}

impl From<EventInput> for ConflictEvent {
    fn from(value: EventInput) -> Self {
        Self {
            title: value.title,
            all_day: value.all_day,
            starts_at: value.starts_at,
            ends_at: value.ends_at,
            location: value.location,
            description: value.description,
        }
    }
}

#[cfg(test)]
mod tests;
