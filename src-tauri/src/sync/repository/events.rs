use super::model::{RemoteEvent, SyncTarget};
use super::now;
use crate::database::{Error, Result};
use crate::events::model::EventInput;
use rusqlite::{Connection, params};
use uuid::Uuid;

pub(super) fn insert_event(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    content: &EventInput,
    remote: &RemoteEvent,
) -> Result<()> {
    let timestamp = now();
    transaction.execute(
        "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at,
         ends_at, location, description, recurrence, provider_data, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5),
         IIF(?4, NULL, ?6), ?7, ?8, ?9, ?10, COALESCE(?11, ?12), COALESCE(?13, ?12))",
        params![
            event_id,
            target.calendar_id,
            content.title,
            content.all_day,
            content.starts_at,
            content.ends_at,
            content.location,
            content.description,
            remote.recurrence,
            remote.payload,
            remote.created_at,
            timestamp,
            remote.updated_at
        ],
    )?;
    insert_link(transaction, target, generation, event_id, remote)
}

pub fn update_event(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    content: &EventInput,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "UPDATE events SET title = ?2, all_day = ?3, start_date = IIF(?3, ?4, NULL),
         end_date = IIF(?3, ?5, NULL), starts_at = IIF(?3, NULL, ?4), ends_at = IIF(?3, NULL, ?5),
         location = ?6, description = ?7, recurrence = ?8, provider_data = ?9, deleted_at = NULL,
         updated_at = COALESCE(?10, ?11) WHERE id = ?1 AND calendar_id = ?12",
        params![
            event_id,
            content.title,
            content.all_day,
            content.starts_at,
            content.ends_at,
            content.location,
            content.description,
            remote.recurrence,
            remote.payload,
            remote.updated_at,
            now(),
            target.calendar_id
        ],
    )?;
    insert_link(transaction, target, generation, event_id, remote)
}

pub fn insert_link(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "INSERT INTO external_event_links (id, event_id, account_id, calendar_id,
         provider_event_id, etag, provider_payload, generation)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(account_id, calendar_id, provider_event_id) DO UPDATE SET
         etag = excluded.etag, provider_payload = excluded.provider_payload,
         generation = excluded.generation",
        params![
            Uuid::new_v4().to_string(),
            event_id,
            target.account_id,
            target.calendar_id,
            remote.provider_event_id,
            remote.etag,
            remote.payload,
            generation
        ],
    )?;
    Ok(())
}

pub(super) fn update_link(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "UPDATE external_event_links SET etag = ?4, provider_payload = ?5, generation = ?6
         WHERE account_id = ?1 AND calendar_id = ?2 AND provider_event_id = ?3",
        params![
            target.account_id,
            target.calendar_id,
            remote.provider_event_id,
            remote.etag,
            remote.payload,
            generation
        ],
    )?;
    Ok(())
}

pub(super) fn has_pending(
    connection: &Connection,
    target: &SyncTarget,
    event_id: &str,
) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2
             AND event_id = ?3 AND status IN ('pending', 'retry', 'processing', 'failed', 'conflict'))",
            params![target.account_id, target.calendar_id, event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub fn instances_of(
    connection: &Connection,
    target: &SyncTarget,
    series: &[String],
) -> Result<Vec<String>> {
    let mut statement = connection.prepare(
        "SELECT provider_event_id FROM external_event_links WHERE calendar_id = ?1
         AND json_extract(provider_payload, '$.recurringEventId')
           IN (SELECT value FROM json_each(?2))",
    )?;
    let series = serde_json::to_string(series).map_err(|_| Error::Storage)?;
    let ids = statement
        .query_map([&target.calendar_id, &series], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(ids)
}

pub(super) fn has_unconfirmed_create(
    connection: &Connection,
    target: &SyncTarget,
    event: &RemoteEvent,
) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2
             AND operation = 'create' AND (replace(event_id, '-', '') = ?3
             OR event_id = json_extract(?4, '$.transactionId')))",
            params![
                target.account_id,
                target.calendar_id,
                event.provider_event_id.split('_').next(),
                event.payload
            ],
            |row| row.get(0),
        )
        .map_err(Into::into)
}
