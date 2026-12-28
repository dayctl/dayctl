use super::super::model::{Event, ProviderOccurrence};
use super::super::projection;
use super::super::provider_series;
use super::super::repository::{self, list_between};
use super::super::series_rows::load;
use super::super::sync_state::{self};
use super::model::{FailedSeries, RangeItem, Snapshot, Stored};
use super::{DATE, TIMESTAMP, resolve};
use crate::database::{Error, Result};
use crate::recurrence::{self, Limits, Window};
use crate::reminders::store::{self};
use chrono::{Days, NaiveDate, NaiveTime};
use rusqlite::Connection;
use std::collections::HashMap;

pub fn snapshot(connection: &Connection, window: &Window) -> Result<Snapshot> {
    let (first_date, end_date) = window.dates();
    let events = list_between(
        connection,
        (
            &window.start.format(TIMESTAMP).to_string(),
            &window.end.format(TIMESTAMP).to_string(),
        ),
        (
            &first_date.format(DATE).to_string(),
            &end_date.format(DATE).to_string(),
        ),
    )?;
    let mut statement =
        connection.prepare("SELECT id, calendar_id FROM event_series ORDER BY id")?;
    let ids = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut series = Vec::with_capacity(ids.len());
    for (series_id, calendar_id) in ids {
        series.push(match load(connection, &series_id) {
            Ok(loaded) => Stored::Ready(Box::new(loaded)),
            Err(Error::Invalid(message)) => Stored::Failed(FailedSeries {
                series_id,
                calendar_id,
                error: recurrence::Error::Invalid(message),
            }),
            Err(error) => return Err(error),
        });
    }
    let mut pending = Vec::new();
    let mut series_only = Vec::new();
    for projected in projection::series(connection)? {
        pending.push(projected.id.clone());
        if provider_series::is_instance(connection, &projected.id)? {
            series_only.push(projected.id.clone());
        }
        series.push(Stored::Ready(Box::new(projected)));
    }
    let mut reminders = HashMap::new();
    for stored in &series {
        if let Stored::Ready(series) = stored {
            reminders.insert(series.id.clone(), store::of_series(connection, &series.id)?);
        }
    }
    Ok(Snapshot {
        events,
        series,
        pending,
        series_only,
        states: sync_state::all(connection)?,
        reminders,
    })
}

pub fn library(connection: &Connection, today: NaiveDate) -> Result<Vec<Event>> {
    let limits = Limits::default();
    let mut events = repository::stored(connection, true)?;
    for series in projection::series(connection)? {
        let first = series.schedule.position().date();
        let start = today
            .checked_sub_days(Days::new(LIBRARY_PAST_DAYS))
            .map_or(first, |past| first.max(past));
        let midnight = |day: NaiveDate| day.and_time(NaiveTime::MIN).and_utc();
        let window = Window {
            start: midnight(start),
            end: midnight(start + Days::new(LIBRARY_DAYS)),
            viewer: chrono_tz::UTC,
        };
        let snapshot = Snapshot {
            events: Vec::new(),
            pending: vec![series.id.clone()],
            series_only: if provider_series::is_instance(connection, &series.id)? {
                vec![series.id.clone()]
            } else {
                Vec::new()
            },
            series: vec![Stored::Ready(Box::new(series))],
            states: sync_state::all(connection)?,
            reminders: HashMap::new(),
        };
        events.extend(
            resolve(snapshot, &window, &limits)?
                .items
                .into_iter()
                .filter_map(|RangeItem { event, occurrence }| {
                    let reference = occurrence?;
                    Some(Event {
                        id: reference.id,
                        occurrence: Some(ProviderOccurrence {
                            series_id: reference.series_id,
                            original_start: reference.original_start,
                            revision: reference.revision,
                            modified: reference.modified,
                            recurrence: reference.recurrence,
                            pending: reference.pending,
                            series_only: reference.series_only,
                        }),
                        ..event
                    })
                }),
        );
    }
    Ok(events)
}

pub(super) const LIBRARY_PAST_DAYS: u64 = 366;

pub(super) const LIBRARY_DAYS: u64 = 732;
