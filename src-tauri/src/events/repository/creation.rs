use super::super::model::{Event, EventInput};
use super::super::validation::{format_timestamp, validate_event, validate_untitled_event};
use super::outbox::enqueue_remote;
use super::permissions::ensure_writable_calendar;
use super::read;
use crate::database::Result;
use crate::providers::{NewRecurrence, StoredMutationV1};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

pub fn create_recurring(
    connection: &mut Connection,
    input: EventInput,
    recurrence: Option<NewRecurrence>,
) -> Result<Event> {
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
            "location, description, created_at, updated_at) VALUES (?1, ?2, ",
            "?3, ?4, ",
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
    let mutation = StoredMutationV1::Upsert {
        event,
        changed: None,
        recurrence,
        series: None,
    };
    enqueue_remote(&transaction, &id, &calendar_id, "create", mutation, None)?;
    transaction.commit()?;
    Ok(saved)
}

pub fn create_copy(
    transaction: &rusqlite::Transaction<'_>,
    calendar_id: &str,
    input: EventInput,
    recurrence: Option<NewRecurrence>,
) -> Result<Event> {
    let mut event = validate_untitled_event(input)?;
    ensure_writable_calendar(transaction, calendar_id)?;
    event.calendar_id = Some(calendar_id.to_owned());
    let id = Uuid::new_v4().to_string();
    let saved = transaction.query_row(
        concat!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at, ",
            "location, description, created_at, updated_at) VALUES (?1, ?2, ",
            "?3, ?4, ",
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
    let mutation = StoredMutationV1::Upsert {
        event,
        changed: None,
        recurrence,
        series: None,
    };
    enqueue_remote(transaction, &id, calendar_id, "create", mutation, None)?;
    Ok(saved)
}

pub(super) fn stable_provider_event_id(event_id: &str) -> String {
    Uuid::parse_str(event_id)
        .map(|id| id.simple().to_string())
        .unwrap_or_default()
}
