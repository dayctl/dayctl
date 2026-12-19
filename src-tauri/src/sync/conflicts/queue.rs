use rusqlite::{Connection, Transaction, params};
use uuid::Uuid;

use super::model::ConflictRecord;
use super::recurrence::queued_recurrence;
use crate::database::{Error, Result};
use crate::providers::{DecodedMutation, SeriesScope, StoredMutation, StoredMutationV1};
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

pub(super) fn has_occurrence_changes(
    connection: &Connection,
    record: &ConflictRecord,
) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM sync_outbox
             WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3
             AND json_extract(mutation, '$.mutation.kind') = 'occurrence')",
            params![record.account_id, record.calendar_id, record.event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn has_move(connection: &Connection, record: &ConflictRecord) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1
             AND calendar_id = ?2 AND event_id = ?3
             AND json_extract(mutation, '$.mutation.kind') = 'move')",
            params![record.account_id, record.calendar_id, record.event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) struct QueuedSeries {
    pub(super) scope: SeriesScope,

    pub(super) partly_applied: bool,
}

pub(super) fn series_change(
    connection: &Connection,
    record: &ConflictRecord,
) -> Result<Option<QueuedSeries>> {
    let mut statement = connection.prepare(
        "SELECT mutation, COALESCE(json_extract(progress, '$.replaced'), 0) FROM sync_outbox
         WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3
         ORDER BY created_at DESC, rowid DESC",
    )?;
    let rows = statement.query_map(
        params![record.account_id, record.calendar_id, record.event_id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, bool>(1)?)),
    )?;
    for row in rows {
        let (mutation, partly_applied) = row?;
        if let Ok(DecodedMutation::Versioned(mutation)) = StoredMutation::decode(&mutation)
            && let Some(series) = mutation.series()
        {
            return Ok(Some(QueuedSeries {
                scope: series.scope,
                partly_applied,
            }));
        }
    }
    Ok(None)
}

pub(super) fn requeue_series(
    transaction: &Transaction<'_>,
    record: &ConflictRecord,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    transaction.execute(
        "UPDATE sync_outbox SET status = 'pending', retry_after = NULL, updated_at = ?4,
         base_etag = COALESCE(?5, base_etag),
         progress = IIF(json_extract(progress, '$.replaced')
             OR json_array_length(progress, '$.truncated') > 0,
           json_set(progress, '$.recheck', json('true')), '{\"recheck\":true}')
         WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![
            record.account_id,
            record.calendar_id,
            record.event_id,
            repository::now(),
            remote.and_then(|event| event.etag.as_deref())
        ],
    )?;
    Ok(())
}

pub(super) fn delete_pending(transaction: &Transaction<'_>, record: &ConflictRecord) -> Result<()> {
    transaction.execute(
        "DELETE FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![record.account_id, record.calendar_id, record.event_id],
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
