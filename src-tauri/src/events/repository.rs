use rusqlite::{Connection, OptionalExtension, Row, params};

use super::model::{Event, EventInput, ProviderOccurrence};
use super::projection;
use super::sync_state;
use super::validation::format_timestamp;
use crate::database::{Error, Result};
use crate::reminders::store as reminders;

mod movement;
mod outbox;

macro_rules! columns {
    () => {
        concat!(
        "id, calendar_id, title, all_day, COALESCE(start_date, starts_at), COALESCE(end_date, ends_at), location, description, ",

        "COALESCE((SELECT json_extract(l.provider_payload, '$.locked') = 1 ",
        "OR json_extract(l.provider_payload, '$.eventType') IN ('birthday', 'fromGmail') ",
        "OR (json_extract(l.provider_payload, '$.organizer') IS NOT NULL ",
        "AND json_extract(l.provider_payload, '$.organizer.self') IS NOT 1 ",
        "AND json_extract(l.provider_payload, '$.guestsCanModify') IS NOT 1) ",
        "FROM external_event_links l WHERE l.event_id = events.id), 0), ",
        "(SELECT COALESCE(json_extract(l.provider_payload, '$.originalStartTime.dateTime'), ",
        "json_extract(l.provider_payload, '$.originalStartTime.date'), events.starts_at, events.start_date) ",
        "FROM external_event_links l WHERE l.event_id = events.id ",
        "AND json_extract(l.provider_payload, '$.recurringEventId') IS NOT NULL), ",
        "(SELECT l.etag FROM external_event_links l WHERE l.event_id = events.id), ",
        "(SELECT json_extract(o.mutation, '$.mutation.destination_calendar_id') FROM sync_outbox o ",
        "WHERE o.event_id = events.id AND json_extract(o.mutation, '$.mutation.kind') = 'move')"
        )
    };
}

mod creation;
mod permissions;
mod scoped;
pub(crate) use creation::create_copy;
pub(super) use creation::create_recurring;
pub use permissions::calendar_id_for_event;
pub(super) use scoped::{SeriesEdit, delete_scoped, update_scoped};

#[cfg(test)]
pub fn list(connection: &mut Connection) -> Result<Vec<Event>> {
    stored(connection, false)
}

/// Stored events. `drawn` leaves out the ones a queued series takes the place of.
pub(super) fn stored(connection: &Connection, drawn: bool) -> Result<Vec<Event>> {
    let mut statement = connection.prepare(concat!(
        "SELECT ",
        columns!(),
        " FROM events WHERE deleted_at IS NULL"
    ))?;
    let events = statement
        .query_map([], read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut events = events;
    projection::apply(connection, &mut events, drawn)?;
    stamp(connection, &mut events)?;

    Ok(events)
}

pub(super) fn of_calendar(connection: &Connection, calendar_id: &str) -> Result<Vec<Event>> {
    connection
        .prepare(concat!(
            "SELECT ",
            columns!(),
            " FROM events WHERE calendar_id = ?1 AND deleted_at IS NULL ORDER BY id"
        ))?
        .query_map([calendar_id], read)?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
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
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut events = events;
    projection::apply(connection, &mut events, true)?;
    stamp(connection, &mut events)?;
    for event in &mut events {
        reminders::attach(connection, event)?;
    }
    Ok(events)
}

fn stamp(connection: &Connection, events: &mut [Event]) -> Result<()> {
    let states = sync_state::all(connection)?;
    for event in events {
        event.sync_state = states.get(&event.id).copied();
    }
    Ok(())
}

pub fn create(connection: &mut Connection, input: EventInput) -> Result<Event> {
    create_recurring(connection, input, None)
}

pub fn update(connection: &mut Connection, id: &str, input: EventInput) -> Result<Event> {
    update_scoped(connection, id, input, SeriesEdit::default())
}

pub fn delete(connection: &mut Connection, id: &str) -> Result<()> {
    delete_scoped(connection, id, None)
}

pub(super) fn find(connection: &Connection, id: &str) -> Result<Event> {
    connection
        .query_row(
            concat!("SELECT ", columns!(), " FROM events WHERE id = ?1"),
            [id],
            read,
        )
        .optional()?
        .ok_or(Error::NotFound)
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
        read_only: row.get(8)?,
        occurrence: row
            .get::<_, Option<String>>(9)?
            .map(|start| -> rusqlite::Result<_> {
                Ok(ProviderOccurrence {
                    series_id: row.get(0)?,
                    original_start: start.replace(['-', ':'], "").chars().take(15).collect(),
                    revision: row.get::<_, Option<String>>(10)?.unwrap_or_default(),
                    modified: false,
                    recurrence: None,
                    pending: false,
                    series_only: false,
                })
            })
            .transpose()?,
        sync_state: None,
        moving_to: row.get(11)?,
        reminders: None,
        reminders_synced: false,
    })
}
