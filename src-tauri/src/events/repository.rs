use rusqlite::{Connection, OptionalExtension, Row, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::model::{Event, EventInput};
use super::validation::{format_timestamp, validate_event, validate_id};
use crate::database::{Error, Result};
use crate::providers::{StoredMutation, StoredMutationV1};

macro_rules! columns {
    () => {
        "id, calendar_id, title, all_day, COALESCE(start_date, starts_at), COALESCE(end_date, ends_at), location, description"
    };
}

pub fn list(connection: &mut Connection) -> Result<Vec<Event>> {
    let mut statement = connection.prepare(concat!(
        "SELECT ",
        columns!(),
        " FROM events WHERE deleted_at IS NULL"
    ))?;
    let events = statement
        .query_map([], read)?
        .collect::<rusqlite::Result<_>>()?;

    Ok(events)
}

pub(super) fn list_between(
    connection: &Connection,
    starts: (&str, &str),
    dates: (&str, &str),
) -> Result<Vec<Event>> {
    let mut statement = connection.prepare(concat!(
        "SELECT ",
        columns!(),
        " FROM events WHERE deleted_at IS NULL AND (",
        "(all_day = 0 AND starts_at < ?2 AND ends_at > ?1) OR ",
        "(all_day = 1 AND start_date < ?4 AND end_date > ?3))"
    ))?;
    let events = statement
        .query_map(params![starts.0, starts.1, dates.0, dates.1], read)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(events)
}

pub fn create(connection: &mut Connection, input: EventInput) -> Result<Event> {
    let event = validate_event(input)?;
    let id = Uuid::new_v4().to_string();
    let calendar_id: String = event.calendar_id.clone().unwrap_or(connection
        .query_row(
            "SELECT id FROM calendars WHERE is_default = 1 AND access_level IN ('owner', 'writer')",
            [],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or_else(|| "local-personal".to_owned()));
    ensure_writable_calendar(connection, &calendar_id)?;

    let transaction = connection.transaction()?;
    ensure_writable_calendar(&transaction, &calendar_id)?;
    let saved = transaction.query_row(
        concat!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at, ",
            "location, description, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ",
            "IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5), IIF(?4, NULL, ?6), ",
            "?7, ?8, ?9, ?9) RETURNING ",
            columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ], read)?;
    enqueue_remote(&transaction, &id, &calendar_id, "create", &event, None)?;
    transaction.commit()?;
    Ok(saved)
}

pub(crate) fn create_copy(
    transaction: &rusqlite::Transaction<'_>,
    calendar_id: &str,
    input: EventInput,
) -> Result<Event> {
    let mut event = validate_event(input)?;
    ensure_writable_calendar(transaction, calendar_id)?;
    event.calendar_id = Some(calendar_id.to_owned());
    let id = Uuid::new_v4().to_string();
    let saved = transaction.query_row(
        concat!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at, ",
            "location, description, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ",
            "IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5), IIF(?4, NULL, ?6), ",
            "?7, ?8, ?9, ?9) RETURNING ", columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ],
        read,
    )?;
    enqueue_remote(transaction, &id, calendar_id, "create", &event, None)?;
    Ok(saved)
}

pub fn update(connection: &mut Connection, id: &str, input: EventInput) -> Result<Event> {
    validate_id(id)?;
    let event = validate_event(input)?;
    let old_calendar_id: String = connection
        .query_row(
            "SELECT calendar_id FROM events WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)?;
    let calendar_id = event.calendar_id.as_deref().unwrap_or(&old_calendar_id);
    if calendar_id != old_calendar_id {
        return Err(Error::Invalid(
            "Moving events between calendars is not supported.",
        ));
    }
    ensure_writable_calendar(connection, calendar_id)?;

    let transaction = connection.transaction()?;
    ensure_writable_calendar(&transaction, calendar_id)?;
    let saved = transaction.query_row(
        concat!(
            "UPDATE events SET calendar_id = ?2, title = ?3, all_day = ?4, ",
            "start_date = IIF(?4, ?5, NULL), end_date = IIF(?4, ?6, NULL), ",
            "starts_at = IIF(?4, NULL, ?5), ends_at = IIF(?4, NULL, ?6), ",
            "location = ?7, description = ?8, updated_at = ?9 WHERE id = ?1 RETURNING ",
            columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ],
        read,
    )?;
    let etag: Option<String> = transaction
        .query_row(
            "SELECT etag FROM external_event_links WHERE event_id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    enqueue_remote(
        &transaction,
        id,
        calendar_id,
        "update",
        &event,
        etag.as_deref(),
    )?;
    transaction.commit()?;
    Ok(saved)
}

pub fn delete(connection: &mut Connection, id: &str) -> Result<()> {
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
        let mutation = StoredMutation::encode(StoredMutationV1::Delete {
            provider_event_id: Some(provider_id),
        })
        .map_err(|_| Error::Storage)?;
        let timestamp = format_timestamp(OffsetDateTime::now_utc());
        transaction.execute(
            "UPDATE events SET deleted_at = ?2 WHERE id = ?1",
            params![id, timestamp],
        )?;
        transaction.execute("INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag, mutation, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'delete', ?5, ?6, 'pending', ?7, ?7)", params![Uuid::new_v4().to_string(), account_id, calendar_id, id, etag, mutation, timestamp])?;
    } else {
        transaction.execute("DELETE FROM events WHERE id = ?1", [id])?;
    }
    transaction.commit()?;
    Ok(())
}

pub fn calendar_id_for_event(connection: &Connection, id: &str) -> Result<String> {
    connection
        .query_row(
            "SELECT calendar_id FROM events WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)
}

fn ensure_writable_calendar(connection: &Connection, calendar_id: &str) -> Result<()> {
    match connection.query_row(
        "SELECT access_level FROM calendars WHERE id = ?1 AND source IN ('local', 'google') AND access_level IN ('owner', 'writer')",
        [calendar_id],
        |row| row.get::<_, String>(0),
    ) {
        Ok(_) => Ok(()),
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            Err(Error::Invalid("Calendar is not writable."))
        }
        Err(error) => Err(error.into()),
    }
}

fn enqueue_remote(
    transaction: &rusqlite::Transaction<'_>,
    event_id: &str,
    calendar_id: &str,
    operation: &str,
    event: &EventInput,
    etag: Option<&str>,
) -> Result<()> {
    let account_id: Option<String> = transaction.query_row(
        "SELECT account_id FROM calendars WHERE id = ?1 AND source = 'google' AND access_level IN ('owner', 'writer')",
        [calendar_id], |row| row.get(0),
    ).optional()?.flatten();
    let Some(account_id) = account_id else {
        return Ok(());
    };
    let mutation = StoredMutation::encode(StoredMutationV1::Upsert {
        event: event.clone(),
    })
    .map_err(|_| Error::Storage)?;
    let timestamp = format_timestamp(OffsetDateTime::now_utc());
    if operation == "update" {
        let coalesced = transaction.execute(
            "UPDATE sync_outbox SET operation = 'create', mutation = ?2, status = 'pending',
             retry_after = NULL, updated_at = ?3 WHERE event_id = ?1 AND operation = 'create'
             AND status IN ('pending', 'retry')",
            params![event_id, mutation, timestamp],
        )?;
        if coalesced > 0 {
            return Ok(());
        }
        let coalesced = transaction.execute(
            "UPDATE sync_outbox SET mutation = ?2, status = 'pending', retry_after = NULL,
             updated_at = ?3 WHERE event_id = ?1 AND operation = 'update'
             AND status IN ('pending', 'retry')",
            params![event_id, mutation, timestamp],
        )?;
        if coalesced > 0 {
            return Ok(());
        }
    }
    transaction.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag,
         mutation, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7,
         'pending', ?8, ?8)",
        params![
            Uuid::new_v4().to_string(),
            account_id,
            calendar_id,
            event_id,
            operation,
            etag,
            mutation,
            timestamp
        ],
    )?;
    Ok(())
}

fn stable_provider_event_id(event_id: &str) -> String {
    Uuid::parse_str(event_id)
        .map(|id| id.simple().to_string())
        .unwrap_or_default()
}

fn read(row: &Row) -> rusqlite::Result<Event> {
    Ok(Event {
        id: row.get(0)?,
        calendar_id: row.get(1)?,
        content: EventInput {
            calendar_id: None,
            title: row.get(2)?,
            all_day: row.get(3)?,
            starts_at: row.get(4)?,
            ends_at: row.get(5)?,
            location: row.get(6)?,
            description: row.get(7)?,
        },
    })
}
