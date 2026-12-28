mod completion;
mod failures;
pub use completion::{advance_resource, complete_outbox, rebase_outbox};
pub use failures::{
    fail_outbox, mark_reconnect_required, record_create_conflict, record_outbox_conflict,
    retry_failed, save_progress,
};

use rusqlite::{Connection, params};

use super::{OutboxItem, SyncTarget, now};
use crate::database::Result;

const HELD_BY_CONFLICT: &str = "EXISTS (SELECT 1 FROM sync_conflicts f
 WHERE f.account_id = o.account_id AND f.calendar_id = o.calendar_id AND f.event_id = o.event_id
 AND NOT (f.resolution_status = 'queued' AND f.resolution_event_id IS o.event_id)
 AND NOT (f.resolution_status = 'open'
   AND json_extract(o.mutation, '$.mutation.kind') = 'move'))";

const HELD_BY_CREATION: &str = "(json_extract(o.mutation, '$.mutation.kind') = 'occurrence'
 AND EXISTS (SELECT 1 FROM sync_outbox series WHERE series.event_id = o.event_id
 AND json_extract(series.mutation, '$.mutation.kind') = 'upsert'))";

const HELD_BY_SERIES: &str = "EXISTS (SELECT 1 FROM sync_outbox other
 JOIN external_event_links theirs ON theirs.event_id = other.event_id
 JOIN external_event_links mine ON mine.event_id = o.event_id
 WHERE other.account_id = o.account_id AND other.calendar_id = o.calendar_id
 AND other.event_id != o.event_id
 AND (json_extract(theirs.provider_payload, '$.recurringEventId')
     = json_extract(mine.provider_payload, '$.recurringEventId')
   OR json_extract(mine.provider_payload, '$.recurringEventId') = replace(other.id, '-', ''))
 AND (other.status IN ('pending', 'retry', 'processing', 'conflict')
   OR (other.status = 'failed' AND json_extract(other.progress, '$.replaced')))
 AND (json_extract(other.mutation, '$.mutation.series') IS NOT NULL
   OR json_extract(o.mutation, '$.mutation.series') IS NOT NULL)
 AND (other.status IN ('conflict', 'failed')
   OR (other.created_at, other.rowid) < (o.created_at, o.rowid)))";

pub fn pending_outbox(connection: &Connection, target: &SyncTarget) -> Result<Vec<OutboxItem>> {
    let mut statement = connection.prepare(&format!(
        "SELECT o.id, o.account_id, o.calendar_id, c.provider_calendar_id, c.source, o.event_id,
         l.provider_event_id, o.operation, o.base_etag, o.mutation, o.attempt_count, o.base_payload FROM sync_outbox o
         JOIN calendars c ON c.id = o.calendar_id LEFT JOIN external_event_links l ON l.event_id = o.event_id
         WHERE o.account_id = ?1 AND o.calendar_id = ?2 AND o.status IN ('pending', 'retry')
         AND (o.retry_after IS NULL OR o.retry_after <= ?3) AND NOT {HELD_BY_CONFLICT}
         AND NOT {HELD_BY_CREATION}
         ORDER BY o.created_at, o.rowid"
    ))?;
    statement
        .query_map(
            params![target.account_id, target.calendar_id, now()],
            |row| {
                Ok(OutboxItem {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    calendar_id: row.get(2)?,
                    provider_calendar_id: row.get(3)?,
                    provider: row.get(4)?,
                    event_id: row.get(5)?,
                    provider_event_id: row.get(6)?,
                    operation: row.get(7)?,
                    base_etag: row.get(8)?,
                    mutation: row.get(9)?,
                    progress: None,
                    attempt_count: row.get(10)?,
                    base_payload: row.get(11)?,
                })
            },
        )?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn release_conflicted_moves(connection: &mut Connection, account_id: &str) -> Result<()> {
    super::moves::release_conflicted_moves(connection, account_id)
}

pub fn claim_outbox(connection: &Connection, item: &OutboxItem) -> Result<Option<OutboxItem>> {
    let claimed = connection.execute(
        &format!(
            "UPDATE sync_outbox AS o SET status = 'processing', updated_at = ?2 WHERE o.id = ?1
             AND o.calendar_id = ?3
             AND o.status IN ('pending', 'retry') AND (o.retry_after IS NULL OR o.retry_after <= ?2)
             AND NOT {HELD_BY_CONFLICT}
             AND NOT EXISTS (SELECT 1 FROM sync_outbox earlier WHERE earlier.account_id = o.account_id
               AND earlier.calendar_id = o.calendar_id AND earlier.event_id = o.event_id
               AND earlier.status IN ('pending', 'retry', 'processing')
               AND (earlier.created_at, earlier.rowid) < (o.created_at, o.rowid))
             AND NOT {HELD_BY_SERIES} AND NOT {HELD_BY_CREATION}"
        ),
        params![item.id, now(), item.calendar_id],
    )?;
    if claimed != 1 {
        return Ok(None);
    }
    let mut current = item.clone();
    (
        current.provider_event_id,
        current.base_etag,
        current.mutation,
        current.progress,
        current.base_payload,
    ) = connection.query_row(
        "SELECT l.provider_event_id, o.base_etag, o.mutation, o.progress, o.base_payload
     FROM sync_outbox o
     LEFT JOIN external_event_links l ON l.event_id = o.event_id
     WHERE o.id = ?1",
        [&item.id],
        |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
    )?;
    Ok(Some(current))
}
