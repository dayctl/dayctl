mod model;
pub use model::{Details, Override, Series, SeriesException, SeriesInput};

mod exceptions;
pub(super) use exceptions::insert_exception;
#[cfg(test)]
pub use exceptions::{delete_exception, put_exception};

use std::collections::BTreeSet;

use rusqlite::{Connection, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::series_rows::{encode_dates, encode_schedule, exists, load};
use super::validation::{format_timestamp, validate_id, validate_text};
use crate::database::{Error, Result};
use crate::recurrence::{self, Schedule};

pub fn create(
    connection: &mut Connection,
    calendar_id: &str,
    input: SeriesInput,
) -> Result<Series> {
    let input = validate(input)?;
    let id = Uuid::new_v4().to_string();
    let transaction = connection.transaction()?;
    ensure_local(&transaction, calendar_id)?;
    save(&transaction, calendar_id, &id, &input)?;
    let series = load(&transaction, &id)?;
    transaction.commit()?;
    Ok(series)
}

pub(super) fn insert(
    connection: &Connection,
    calendar_id: &str,
    input: SeriesInput,
    exceptions: &[SeriesException],
) -> Result<String> {
    let input = validate(input)?;
    let id = Uuid::new_v4().to_string();
    ensure_local(connection, calendar_id)?;
    save(connection, calendar_id, &id, &input)?;
    for exception in exceptions {
        insert_exception(connection, &id, &input.schedule, exception)?;
    }
    Ok(id)
}

pub fn read(connection: &Connection, calendar_id: &str, id: &str) -> Result<Series> {
    validate_id(id)?;
    if !exists(connection, id, calendar_id)? {
        return Err(Error::NotFound);
    }
    load(connection, id)
}

pub fn update(
    connection: &mut Connection,
    calendar_id: &str,
    id: &str,
    input: SeriesInput,
) -> Result<Series> {
    let input = validate(input)?;
    let transaction = connection.transaction()?;
    let current = writable(&transaction, calendar_id, id)?;
    let same_frame = match (current.schedule, input.schedule) {
        (Schedule::AllDay { .. }, Schedule::AllDay { .. }) => true,
        (Schedule::Timed { zone: old, .. }, Schedule::Timed { zone: new, .. }) => old == new,
        _ => false,
    };
    let changed: BTreeSet<_> = current
        .exceptions
        .iter()
        .map(|item| item.position)
        .collect();
    if !changed.is_empty()
        && (!same_frame || !recurrence::contains(&input.schedule, &input.recurrence, &changed)?)
    {
        return Err(Error::Invalid(
            "Remove changed occurrences before changing the schedule.",
        ));
    }
    save(&transaction, calendar_id, id, &input)?;
    let series = load(&transaction, id)?;
    transaction.commit()?;
    Ok(series)
}

pub fn delete(connection: &mut Connection, calendar_id: &str, id: &str) -> Result<()> {
    let transaction = connection.transaction()?;
    writable(&transaction, calendar_id, id)?;
    transaction.execute("DELETE FROM event_series WHERE id = ?1", [id])?;
    transaction.commit()?;
    Ok(())
}

pub(super) fn save(
    connection: &Connection,
    calendar_id: &str,
    id: &str,
    input: &SeriesInput,
) -> Result<()> {
    let columns = encode_schedule(&input.schedule);
    connection.execute(
        "INSERT INTO event_series (id, calendar_id, title, location, description, time_kind,
         time_zone, starts, duration, rule, rdates, exdates, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)
         ON CONFLICT(id) DO UPDATE SET title = ?3, location = ?4, description = ?5,
         time_kind = ?6, time_zone = ?7, starts = ?8, duration = ?9, rule = ?10,
         rdates = ?11, exdates = ?12, updated_at = ?13",
        params![
            id,
            calendar_id,
            input.details.title,
            input.details.location,
            input.details.description,
            columns.kind,
            columns.zone,
            columns.starts,
            columns.duration,
            input.recurrence.rule,
            encode_dates(&input.schedule, &input.recurrence.rdates)?,
            encode_dates(&input.schedule, &input.recurrence.exdates)?,
            format_timestamp(OffsetDateTime::now_utc()),
        ],
    )?;
    Ok(())
}

fn writable(connection: &Connection, calendar_id: &str, id: &str) -> Result<Series> {
    ensure_local(connection, calendar_id)?;
    read(connection, calendar_id, id)
}

fn ensure_local(connection: &Connection, calendar_id: &str) -> Result<()> {
    let local: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1 AND source = 'local'
         AND access_level IN ('owner', 'writer'))",
        [calendar_id],
        |row| row.get(0),
    )?;
    if !local {
        return Err(Error::Invalid(
            "Recurring events can only be changed in local calendars.",
        ));
    }
    Ok(())
}

pub(super) fn validate_details(details: Details) -> Result<Details> {
    let (title, location, description) =
        validate_text(&details.title, details.location, details.description, false)?;
    Ok(Details {
        title,
        location,
        description,
    })
}

fn validate(input: SeriesInput) -> Result<SeriesInput> {
    Ok(SeriesInput {
        details: validate_details(input.details)?,
        recurrence: recurrence::validate(&input.schedule, &input.recurrence)?,
        schedule: input.schedule,
    })
}
