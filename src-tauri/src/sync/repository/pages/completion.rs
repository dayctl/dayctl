use super::super::conflicts::record_conflict;
use super::super::events::has_pending;
use super::super::model::{EventChanges, SyncTarget};
use super::super::moves::queued_move;
use super::super::now;
use crate::database::Result;
use rusqlite::{Connection, params};

pub fn finish_sync(
    connection: &mut Connection,
    target: &SyncTarget,
    generation: i64,
    sync_token: &str,
    full: bool,
) -> Result<EventChanges> {
    let transaction = connection.transaction()?;
    let mut changes = EventChanges::default();
    if full {
        let mut statement = transaction.prepare(
            "SELECT event_id FROM external_event_links
             WHERE account_id = ?1 AND calendar_id = ?2 AND generation != ?3
             AND json_extract(provider_payload, '$.recurrence') IS NULL",
        )?;
        let stale = statement
            .query_map(
                params![target.account_id, target.calendar_id, generation],
                |row| row.get::<_, String>(0),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        drop(statement);
        for event_id in stale {
            if queued_move(&transaction, &event_id)?.is_some() {
                continue;
            }
            if has_pending(&transaction, target, &event_id)? {
                record_conflict(&transaction, target, &event_id, None, &None)?;
            } else {
                changes.deleted += transaction.execute(
                    "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
                    params![event_id, now()],
                )?;
            }
        }
    }
    transaction.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, sync_token, last_success_at,
         last_error_code, retry_after, generation)
         VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5)
         ON CONFLICT(calendar_id) DO UPDATE SET sync_token = excluded.sync_token,
           last_success_at = excluded.last_success_at, last_error_code = NULL,
           retry_after = NULL, failure_count = 0, generation = excluded.generation",
        params![
            target.calendar_id,
            target.account_id,
            sync_token,
            now(),
            generation
        ],
    )?;
    transaction.commit()?;
    Ok(changes)
}

pub fn retain_resource(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    name: &str,
) -> Result<()> {
    transaction.execute(
        "UPDATE external_event_links SET generation = ?4
         WHERE account_id = ?1 AND calendar_id = ?2
         AND (provider_event_id = ?3 OR substr(provider_event_id, 1, length(?3) + 1) = ?3 || '#')",
        params![target.account_id, target.calendar_id, name, generation],
    )?;
    Ok(())
}
