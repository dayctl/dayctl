mod resolution;
pub use resolution::resolve;

mod model;
mod snapshots;
pub use model::{OccurrenceRef, RangeItem, RangeResult};
pub use snapshots::{library, snapshot};

use chrono::{DateTime, NaiveDate, Utc};

use super::model::{Event, EventInput};
use super::series::Series;
use crate::database::{Error, Result};
use crate::recurrence::{self, Exception, Limits, Occurrence, RecurrenceConfig, Schedule, Window};

const DATE: &str = "%Y-%m-%d";
const TIMESTAMP: &str = "%Y-%m-%dT%H:%M:%S%.3fZ";

#[cfg(test)]
pub fn list(
    connection: &rusqlite::Connection,
    window: &Window,
    limits: &Limits,
) -> Result<RangeResult> {
    resolve(snapshot(connection, window)?, window, limits)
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
            occurrence: None,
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
            read_only: false,
            sync_state: None,
            moving_to: None,
            reminders: None,
            reminders_synced: false,
        },
        occurrence: Some(OccurrenceRef {
            id: format!("{}/{original_start}", series.id),
            series_id: series.id.clone(),
            original_start,
            revision: series.revision.to_string(),
            modified: occurrence.modified,
            recurrence,
            pending: false,
            series_only: false,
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
