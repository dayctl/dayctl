use super::super::series_rows::encode_schedule;
use super::{SeriesException, validate_details, writable};
use crate::database::{Error, Result};
use crate::recurrence::{self, Limits, Schedule};
use chrono::NaiveDateTime;
use rusqlite::{Connection, params};
use std::collections::BTreeSet;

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

pub fn insert_exception(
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
