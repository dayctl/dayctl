use super::super::super::validation::{format_timestamp, validate_id};
use super::super::creation::stable_provider_event_id;
use super::super::find;
use super::super::outbox::mark_conflict_outdated;
use super::super::permissions::ensure_writable_calendar;
use crate::database::{Error, Result};
use crate::providers::{SeriesChange, SeriesScope, StoredMutation, StoredMutationV1};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

pub fn delete_scoped(
    connection: &mut Connection,
    id: &str,
    series: Option<SeriesScope>,
) -> Result<()> {
    validate_id(id)?;

    let transaction = connection.transaction()?;
    let remote: Option<(String, Option<String>, Option<String>)> = transaction.query_row(
        "SELECT e.calendar_id, c.account_id, l.provider_event_id FROM events e
         JOIN calendars c ON c.id = e.calendar_id LEFT JOIN external_event_links l ON l.event_id = e.id
         WHERE e.id = ?1", [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).optional()?;
    let Some((calendar_id, account_id, provider_id)) = remote else {
        return Err(Error::NotFound);
    };
    ensure_writable_calendar(&transaction, &calendar_id)?;
    transaction.execute(
        "DELETE FROM sync_outbox WHERE event_id = ?1 AND (operation != 'create' AND status = 'failed'
         OR json_extract(mutation, '$.mutation.kind') = 'occurrence')",
        [id],
    )?;
    if let Some(account_id) = account_id {
        let provider_id = provider_id.unwrap_or_else(|| stable_provider_event_id(id));
        let etag: Option<String> = transaction
            .query_row(
                "SELECT etag FROM external_event_links WHERE event_id = ?1",
                [id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        let previous_starts_at = find(&transaction, id)?.content.starts_at;
        let mutation = StoredMutation::encode(StoredMutationV1::Delete {
            provider_event_id: Some(provider_id),
            series: series.map(|scope| SeriesChange {
                scope,
                previous_starts_at,
                rules: None,
            }),
        })
        .map_err(|_| Error::Storage)?;
        let timestamp = format_timestamp(OffsetDateTime::now_utc());
        transaction.execute(
            "UPDATE events SET deleted_at = ?2 WHERE id = ?1",
            params![id, timestamp],
        )?;
        mark_conflict_outdated(&transaction, id)?;
        transaction.execute("INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag, mutation, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'delete', ?5, ?6, 'pending', ?7, ?7)", params![Uuid::new_v4().to_string(), account_id, calendar_id, id, etag, mutation, timestamp])?;
    } else {
        transaction.execute("DELETE FROM events WHERE id = ?1", [id])?;
    }
    transaction.commit()?;
    Ok(())
}
