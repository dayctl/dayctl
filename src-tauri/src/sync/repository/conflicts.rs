use super::model::{ConflictLocal, RemoteEvent, SyncTarget};
use super::now;
use crate::database::{Error, Result};
use crate::events::model::EventInput;
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

pub fn local_version(connection: &Connection, event_id: &str) -> Result<ConflictLocal> {
    connection
        .query_row(
            "SELECT title, all_day, COALESCE(start_date, starts_at), COALESCE(end_date, ends_at),
         location, description, deleted_at IS NOT NULL FROM events WHERE id = ?1",
            [event_id],
            |row| {
                Ok(ConflictLocal {
                    content: EventInput {
                        calendar_id: None,
                        title: row.get(0)?,
                        all_day: row.get(1)?,
                        starts_at: row.get(2)?,
                        ends_at: row.get(3)?,
                        location: row.get(4)?,
                        description: row.get(5)?,
                    },
                    deleted: row.get(6)?,
                })
            },
        )
        .map_err(Into::into)
}

pub fn record_conflict(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    event_id: &str,
    remote: Option<&RemoteEvent>,
    etag: &Option<String>,
) -> Result<()> {
    let local = local_version(transaction, event_id)?;
    let local = serde_json::to_string(&local).map_err(|_| Error::Storage)?;
    let base: Option<String> = transaction
        .query_row(
            "SELECT base_etag FROM sync_outbox WHERE event_id = ?1 ORDER BY created_at LIMIT 1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    transaction.execute(
        "INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, base_value, local_value,
         remote_value, remote_etag, created_at, updated_at, revision)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10)
         ON CONFLICT(account_id, calendar_id, event_id) DO UPDATE SET
         base_value = excluded.base_value, local_value = excluded.local_value,
         remote_value = excluded.remote_value, remote_etag = excluded.remote_etag,
         resolution_status = 'open', resolution_event_id = NULL, revision = excluded.revision, updated_at = excluded.updated_at",
        params![Uuid::new_v4().to_string(), target.account_id, target.calendar_id, event_id, base,
            local, remote.map(|event| event.payload.as_str()), etag, now(), Uuid::new_v4().to_string()],
    )?;
    transaction.execute(
        "UPDATE sync_outbox SET status = 'conflict', updated_at = ?4
         WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![target.account_id, target.calendar_id, event_id, now()],
    )?;
    Ok(())
}
