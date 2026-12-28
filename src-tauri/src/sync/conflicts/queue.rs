mod pending;
pub(super) use pending::{
    delete_pending, has_move, has_occurrence_changes, requeue_series, series_change,
};

use rusqlite::{Transaction, params};
use uuid::Uuid;

use super::model::ConflictRecord;
use super::recurrence::queued_recurrence;
use crate::database::{Error, Result};
use crate::providers::{StoredMutation, StoredMutationV1};
use crate::sync::repository::{self, ConflictLocal, RemoteEvent};

pub(super) fn queue_resolution(
    transaction: &Transaction<'_>,
    record: &ConflictRecord,
    event_id: &str,
) -> Result<()> {
    transaction.execute(
        "UPDATE sync_conflicts SET resolution_status = 'queued', resolution_event_id = ?2,
         revision = ?3, updated_at = ?4 WHERE id = ?1",
        params![
            record.id,
            event_id,
            Uuid::new_v4().to_string(),
            repository::now()
        ],
    )?;
    Ok(())
}

pub(super) fn queue_local(
    transaction: &Transaction<'_>,
    record: &ConflictRecord,
    local: &ConflictLocal,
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
        StoredMutationV1::delete(Some(provider_id))
    } else {
        StoredMutationV1::Upsert {
            event: local.content.clone(),
            changed: None,
            recurrence: queued_recurrence(transaction, record)?,
            series: None,
        }
    };

    let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
    let outbox_id = record
        .outbox_id
        .clone()
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    transaction.execute(
        "DELETE FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3 AND id != ?4
         AND COALESCE(json_extract(mutation, '$.mutation.kind'), '') NOT IN ('occurrence', 'move')",
        params![record.account_id, record.calendar_id, record.event_id, outbox_id],
    )?;
    transaction.execute(
        "UPDATE sync_outbox SET status = 'pending', retry_after = NULL,
         base_etag = IIF(json_extract(mutation, '$.mutation.kind') = 'move', ?4, base_etag)
         WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3
         AND json_extract(mutation, '$.mutation.kind') IN ('occurrence', 'move')",
        params![
            record.account_id,
            record.calendar_id,
            record.event_id,
            remote.and_then(|event| event.etag.as_deref())
        ],
    )?;
    if operation == "create" {
        transaction.execute(
            "DELETE FROM sync_outbox WHERE event_id = ?1
             AND json_extract(mutation, '$.mutation.kind') = 'move'",
            [&record.event_id],
        )?;
    }
    transaction.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag,
         mutation, status, attempt_count, retry_after, created_at, updated_at, base_payload)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', 0, NULL, ?8, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET operation = excluded.operation, base_etag = excluded.base_etag,
         mutation = excluded.mutation, status = 'pending', retry_after = NULL, progress = NULL,
         updated_at = excluded.updated_at, base_payload = excluded.base_payload",
        params![outbox_id, record.account_id, record.calendar_id, record.event_id, operation,
            remote.and_then(|event| event.etag.as_deref()), mutation, repository::now(),
            remote.map(|event| event.payload.as_str())],
    )?;
    Ok(())
}
