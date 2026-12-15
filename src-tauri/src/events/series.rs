use std::collections::BTreeSet;

use chrono::NaiveDateTime;
use rusqlite::{Connection, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::series_rows::{encode_dates, encode_schedule, exists, load};
use super::validation::{format_timestamp, validate_id, validate_text};
use crate::database::{Error, Result};
use crate::recurrence::{self, Limits, Recurrence, Schedule};

#[derive(Clone, Debug, PartialEq)]
pub struct Details {
    pub title: String,
    pub location: Option<String>,
    pub description: Option<String>,
}

#[derive(Clone, Debug)]
pub struct SeriesInput {
    pub details: Details,
    pub schedule: Schedule,
    pub recurrence: Recurrence,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Override {
    pub details: Details,
    pub schedule: Schedule,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SeriesException {
    pub position: NaiveDateTime,
    pub replacement: Option<Override>,
}

#[derive(Clone, Debug)]
pub struct Series {
    pub id: String,
    pub revision: i64,
    pub calendar_id: String,
    pub details: Details,
    pub schedule: Schedule,
    pub recurrence: Recurrence,
    pub exceptions: Vec<SeriesException>,
}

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

pub fn put_exception(
    connection: &mut Connection,
    calendar_id: &str,
    series_id: &str,
    exception: SeriesException,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let series = writable(&transaction, calendar_id, series_id)?;
    let position = BTreeSet::from([exception.position]);
    if !recurrence::contains(&series.schedule, &series.recurrence, &position)? {
        return Err(Error::Invalid("The series has no such occurrence."));
    }
    let known = series
        .exceptions
        .iter()
        .any(|item| item.position == exception.position);
    if !known && series.exceptions.len() >= Limits::default().max_dates {
        return Err(Error::Invalid("The series has too many exceptions."));
    }
    insert_exception(&transaction, series_id, &series.schedule, &exception)?;
    transaction.commit()?;
    Ok(())
}

pub(super) fn insert_exception(
    connection: &Connection,
    series_id: &str,
    series_schedule: &Schedule,
    exception: &SeriesException,
) -> Result<()> {
    let replacement = exception
        .replacement
        .as_ref()
        .map(|item| -> Result<_> {
            item.schedule.validate()?;
            Ok((
                validate_details(item.details.clone())?,
                encode_schedule(&item.schedule),
            ))
        })
        .transpose()?;
    let (details, columns) = replacement.unzip();
    connection.execute(
        "INSERT OR REPLACE INTO event_exceptions (series_id, position, title, location,
         description, time_kind, time_zone, starts, duration)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            series_id,
            series_schedule.format_position(exception.position),
            details.as_ref().map(|item| &item.title),
            details.as_ref().and_then(|item| item.location.as_ref()),
            details.as_ref().and_then(|item| item.description.as_ref()),
            columns.as_ref().map(|item| item.kind),
            columns.as_ref().and_then(|item| item.zone),
            columns.as_ref().map(|item| &item.starts),
            columns.as_ref().map(|item| item.duration),
        ],
    )?;
    Ok(())
}

pub fn delete_exception(
    connection: &mut Connection,
    calendar_id: &str,
    series_id: &str,
    position: NaiveDateTime,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let series = writable(&transaction, calendar_id, series_id)?;
    let removed = transaction.execute(
        "DELETE FROM event_exceptions WHERE series_id = ?1 AND position = ?2",
        params![series_id, series.schedule.format_position(position)],
    )?;
    if removed == 0 {
        return Err(Error::NotFound);
    }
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
