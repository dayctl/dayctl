mod occurrences;
mod queued;
mod series;
pub(super) use queued::apply;
use queued::{load, new_rules};
pub(super) use series::{master, read_master, series};

use chrono::{DateTime, NaiveDate, SecondsFormat, TimeDelta};
use rusqlite::Connection;

use crate::database::Result;
use crate::recurrence::{RecurrenceConfig, Schedule};

const DATE: &str = "%Y-%m-%d";

pub(super) struct Master {
    pub(super) schedule: Schedule,
    pub(super) time_zone: String,

    pub(super) config: Option<RecurrenceConfig>,
}

fn instant(text: &str) -> Option<i64> {
    if let Ok(date) = NaiveDate::parse_from_str(text, DATE) {
        return Some(date.and_time(Default::default()).and_utc().timestamp());
    }
    DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|value| value.timestamp())
}

pub(super) fn is_projected(connection: &Connection, event_id: &str) -> Result<bool> {
    Ok(load(connection)?
        .queued
        .iter()
        .any(|queued| queued.event_id == event_id && new_rules(&queued.mutation).is_some()))
}

pub(super) fn shifted(
    first: &str,
    occurrence: &str,
    edited: (&str, &str),
) -> Option<(String, String)> {
    let parse = |text: &str| DateTime::parse_from_rfc3339(text).ok();
    let (first, occurrence, start, end) = (
        parse(first)?,
        parse(occurrence)?,
        parse(edited.0)?,
        parse(edited.1)?,
    );
    let moved = first + (start - occurrence);
    let text = |value: DateTime<chrono::FixedOffset>| {
        value.to_utc().to_rfc3339_opts(SecondsFormat::Millis, true)
    };
    let length: TimeDelta = end - start;
    Some((text(moved), text(moved + length)))
}
