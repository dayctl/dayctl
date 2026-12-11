use chrono::{DateTime, NaiveDate, Utc};
use rusqlite::Connection;
use serde::{Serialize, ser::SerializeStruct};

use super::model::{Event, EventInput};
use super::repository::list_between;
use super::series::Series;
use super::series_rows::load;
use crate::database::{Error, Result};
use crate::recurrence::{self, Exception, Limits, Occurrence, RecurrenceConfig, Schedule, Window};

const DATE: &str = "%Y-%m-%d";
const TIMESTAMP: &str = "%Y-%m-%dT%H:%M:%S%.3fZ";

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OccurrenceRef {
    pub id: String,
    pub series_id: String,
    pub original_start: String,
    pub revision: String,
    pub modified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recurrence: Option<RecurrenceConfig>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RangeItem {
    pub event: Event,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub occurrence: Option<OccurrenceRef>,
}

#[derive(Debug, PartialEq)]
pub struct FailedSeries {
    pub series_id: String,
    pub calendar_id: String,
    pub error: recurrence::Error,
}

impl Serialize for FailedSeries {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        use recurrence::Error::{Invalid, Limit, Unsupported};
        let (kind, message) = match self.error {
            Invalid(message) => ("invalid", message),
            Unsupported(message) => ("unsupported", message),
            Limit(message) => ("limit", message),
        };
        let mut state = serializer.serialize_struct("FailedSeries", 3)?;
        state.serialize_field("seriesId", &self.series_id)?;
        state.serialize_field("calendarId", &self.calendar_id)?;
        state.serialize_field(
            "error",
            &serde_json::json!({ "kind": kind, "message": message }),
        )?;
        state.end()
    }
}

/// `items` is complete only when `failed` is empty.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RangeResult {
    pub items: Vec<RangeItem>,
    pub failed: Vec<FailedSeries>,
}

/// Rows read under the database lock; expanding them needs no connection.
pub struct Snapshot {
    events: Vec<Event>,
    series: Vec<Stored>,
}

enum Stored {
    Ready(Box<Series>),
    Failed(FailedSeries),
}

/// Reads ordinary events overlapping `window` and every series.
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
    Ok(Snapshot { events, series })
}

/// Events and occurrences intersecting the half-open `window`, from SQLite only.
#[cfg(test)]
pub fn list(connection: &Connection, window: &Window, limits: &Limits) -> Result<RangeResult> {
    resolve(snapshot(connection, window)?, window, limits)
}

/// Expands a snapshot into ordered items. Holds no database resources.
pub fn resolve(snapshot: Snapshot, window: &Window, limits: &Limits) -> Result<RangeResult> {
    let limits = limits.clamped();
    window.validate(&limits).map_err(|error| match error {
        recurrence::Error::Limit(message)
        | recurrence::Error::Invalid(message)
        | recurrence::Error::Unsupported(message) => Error::InvalidRange(message),
    })?;
    let mut keyed = snapshot
        .events
        .into_iter()
        .map(|event| {
            let start = event_start(&event.content, window)?;
            Ok((
                start,
                RangeItem {
                    event,
                    occurrence: None,
                },
            ))
        })
        .collect::<Result<Vec<_>>>()?;
    let mut failed = Vec::new();
    let mut total = 0;
    for stored in snapshot.series {
        let series = match stored {
            Stored::Ready(series) => series,
            Stored::Failed(failure) => {
                failed.push(failure);
                continue;
            }
        };
        match expand(&series, window, &limits) {
            Ok(occurrences) => {
                total += occurrences.len();
                if total > usize::from(limits.max_occurrences) {
                    return Err(Error::InvalidRange(
                        "Too many occurrences in the requested range.",
                    ));
                }
                let recurrence = series
                    .recurrence
                    .rule
                    .as_deref()
                    .filter(|_| {
                        series.recurrence.rdates.is_empty() && series.recurrence.exdates.is_empty()
                    })
                    .and_then(|rule| RecurrenceConfig::from_rule(rule, &series.schedule));
                keyed.extend(occurrences.iter().map(|occurrence| {
                    (
                        occurrence.schedule.bounds(window.viewer).0,
                        item(&series, occurrence, window, recurrence.clone()),
                    )
                }));
            }
            Err(error) => failed.push(FailedSeries {
                series_id: series.id.clone(),
                calendar_id: series.calendar_id.clone(),
                error,
            }),
        }
    }
    keyed.sort_by_cached_key(|(start, item)| {
        (
            *start,
            item.event.id.clone(),
            item.occurrence.as_ref().map(|value| value.id.clone()),
        )
    });
    Ok(RangeResult {
        items: keyed.into_iter().map(|(_, item)| item).collect(),
        failed,
    })
}

fn expand(
    series: &Series,
    window: &Window,
    limits: &Limits,
) -> recurrence::Result<Vec<Occurrence>> {
    let exceptions: Vec<Exception> = series
        .exceptions
        .iter()
        .map(|item| Exception {
            position: item.position,
            replacement: item.replacement.as_ref().map(|change| change.schedule),
        })
        .collect();
    recurrence::expand(
        &series.schedule,
        &series.recurrence,
        &exceptions,
        window,
        limits,
    )
}

fn item(
    series: &Series,
    occurrence: &Occurrence,
    window: &Window,
    recurrence: Option<RecurrenceConfig>,
) -> RangeItem {
    let details = series
        .exceptions
        .iter()
        .find(|item| item.position == occurrence.position)
        .and_then(|item| item.replacement.as_ref())
        .map_or(&series.details, |change| &change.details);
    let (all_day, starts_at, ends_at) = match occurrence.schedule {
        Schedule::AllDay { start, .. } => (
            true,
            start.format(DATE).to_string(),
            (start + occurrence.schedule.duration())
                .format(DATE)
                .to_string(),
        ),
        Schedule::Timed { .. } => {
            let (start, end) = occurrence.schedule.bounds(window.viewer);
            (
                false,
                start.format(TIMESTAMP).to_string(),
                end.format(TIMESTAMP).to_string(),
            )
        }
    };
    let original_start = series.schedule.format_position(occurrence.position);
    RangeItem {
        event: Event {
            id: series.id.clone(),
            calendar_id: series.calendar_id.clone(),
            content: EventInput {
                calendar_id: None,
                title: details.title.clone(),
                all_day,
                starts_at,
                ends_at,
                location: details.location.clone(),
                description: details.description.clone(),
            },
        },
        occurrence: Some(OccurrenceRef {
            id: format!("{}/{original_start}", series.id),
            series_id: series.id.clone(),
            original_start,
            revision: series.revision.to_string(),
            modified: occurrence.modified,
            recurrence,
        }),
    }
}

fn event_start(event: &EventInput, window: &Window) -> Result<DateTime<Utc>> {
    if event.all_day {
        let start =
            NaiveDate::parse_from_str(&event.starts_at, DATE).map_err(|_| Error::Storage)?;
        let day = Schedule::AllDay { start, days: 1 };
        return Ok(day.bounds(window.viewer).0);
    }
    DateTime::parse_from_rfc3339(&event.starts_at)
        .map(|value| value.to_utc())
        .map_err(|_| Error::Storage)
}
