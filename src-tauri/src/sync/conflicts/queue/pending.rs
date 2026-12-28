use super::super::model::ConflictRecord;
use crate::database::Result;
use crate::providers::{DecodedMutation, SeriesScope, StoredMutation};
use crate::sync::repository::{self, RemoteEvent};
use rusqlite::{Connection, Transaction, params};

pub fn has_occurrence_changes(connection: &Connection, record: &ConflictRecord) -> Result<bool> {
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

pub fn has_move(connection: &Connection, record: &ConflictRecord) -> Result<bool> {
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

pub fn delete_pending(transaction: &Transaction<'_>, record: &ConflictRecord) -> Result<()> {
    transaction.execute(
        "DELETE FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![record.account_id, record.calendar_id, record.event_id],
    )?;
    Ok(())
}

pub struct QueuedSeries {
    pub scope: SeriesScope,

    pub partly_applied: bool,
}

pub fn series_change(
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

pub fn requeue_series(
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
