use chrono::{NaiveDate, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, Row, params};

use super::series::{Details, Override, Series, SeriesException};
use crate::database::{Error, Result};
use crate::recurrence::{Recurrence, Schedule, Zone};

const DATE: &str = "%Y-%m-%d";
const LOCAL: &str = "%Y-%m-%dT%H:%M:%S";
const UTC: &str = "%Y-%m-%dT%H:%M:%SZ";
const CORRUPT: Error = Error::Invalid("Stored series data is invalid.");

pub(super) struct ScheduleColumns {
    pub kind: &'static str,
    pub zone: Option<&'static str>,
    pub starts: String,
    pub duration: u32,
}

pub(super) fn encode_schedule(schedule: &Schedule) -> ScheduleColumns {
    let (kind, zone, format, duration) = match *schedule {
        Schedule::AllDay { days, .. } => ("date", None, DATE, days),
        Schedule::Timed { zone, seconds, .. } => match zone {
            Zone::Floating => ("floating", None, LOCAL, seconds),
            Zone::Utc => ("utc", None, UTC, seconds),
            Zone::Named(named) => ("zoned", Some(named.name()), LOCAL, seconds),
        },
    };
    ScheduleColumns {
        kind,
        zone,
        starts: schedule.position().format(format).to_string(),
        duration,
    }
}

fn decode_schedule(row: &Row, first: usize) -> Result<Schedule> {
    let kind: String = row.get(first)?;
    let zone: Option<String> = row.get(first + 1)?;
    let starts: String = row.get(first + 2)?;
    let duration: u32 = row.get(first + 3)?;
    let timed = |zone, format| {
        NaiveDateTime::parse_from_str(&starts, format)
            .map(|start| Schedule::Timed {
                start,
                zone,
                seconds: duration,
            })
            .map_err(|_| CORRUPT)
    };
    match (kind.as_str(), zone) {
        ("date", None) => NaiveDate::parse_from_str(&starts, DATE)
            .map(|start| Schedule::AllDay {
                start,
                days: duration,
            })
            .map_err(|_| CORRUPT),
        ("floating", None) => timed(Zone::Floating, LOCAL),
        ("utc", None) => timed(Zone::Utc, UTC),
        ("zoned", Some(name)) => timed(Zone::named(&name)?, LOCAL),
        _ => Err(CORRUPT),
    }
}

pub(super) fn encode_dates(schedule: &Schedule, dates: &[NaiveDateTime]) -> Result<String> {
    let text: Vec<String> = dates
        .iter()
        .map(|date| schedule.format_position(*date))
        .collect();
    serde_json::to_string(&text).map_err(|_| Error::Storage)
}

fn decode_dates(schedule: &Schedule, json: &str) -> Result<Vec<NaiveDateTime>> {
    serde_json::from_str::<Vec<String>>(json)
        .map_err(|_| CORRUPT)?
        .iter()
        .map(|text| schedule.parse_position(text).map_err(Error::from))
        .collect()
}

fn details(row: &Row, first: usize) -> rusqlite::Result<Details> {
    Ok(Details {
        title: row.get(first)?,
        location: row.get(first + 1)?,
        description: row.get(first + 2)?,
    })
}

pub(super) fn load(connection: &Connection, id: &str) -> Result<Series> {
    let mut statement = connection.prepare(
        "SELECT calendar_id, title, location, description, time_kind, time_zone, starts,
         duration, rule, rdates, exdates, revision FROM event_series WHERE id = ?1",
    )?;
    let mut rows = statement.query([id])?;
    let row = rows.next()?.ok_or(Error::NotFound)?;
    let schedule = decode_schedule(row, 4)?;
    Ok(Series {
        id: id.to_owned(),
        revision: row.get(11)?,
        calendar_id: row.get(0)?,
        details: details(row, 1)?,
        recurrence: Recurrence {
            rule: row.get(8)?,
            rdates: decode_dates(&schedule, &row.get::<_, String>(9)?)?,
            exdates: decode_dates(&schedule, &row.get::<_, String>(10)?)?,
        },
        exceptions: load_exceptions(connection, id, &schedule)?,
        schedule,
    })
}

fn load_exceptions(
    connection: &Connection,
    id: &str,
    schedule: &Schedule,
) -> Result<Vec<SeriesException>> {
    let mut statement = connection.prepare(
        "SELECT position, title, location, description, time_kind, time_zone, starts, duration
         FROM event_exceptions WHERE series_id = ?1 ORDER BY position",
    )?;
    let mut rows = statement.query(params![id])?;
    let mut exceptions = Vec::new();
    while let Some(row) = rows.next()? {
        let modified = row.get::<_, Option<String>>(1)?.is_some();
        let replacement = modified
            .then(|| -> Result<Override> {
                Ok(Override {
                    details: details(row, 1)?,
                    schedule: decode_schedule(row, 4)?,
                })
            })
            .transpose()?;
        exceptions.push(SeriesException {
            position: schedule.parse_position(&row.get::<_, String>(0)?)?,
            replacement,
        });
    }
    Ok(exceptions)
}

pub(super) fn exists(connection: &Connection, id: &str, calendar_id: &str) -> Result<bool> {
    Ok(connection
        .query_row(
            "SELECT 1 FROM event_series WHERE id = ?1 AND calendar_id = ?2",
            [id, calendar_id],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}
