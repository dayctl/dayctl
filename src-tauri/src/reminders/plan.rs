use chrono::{DateTime, NaiveDate, TimeDelta, Utc};
use chrono_tz::Tz;

use super::store::LONGEST_LEAD;
use crate::database::{Database, Error, Result};
use crate::events::range::{self, RangeItem};
use crate::recurrence::{Limits, Window, Zone};

pub const LOOK_BACK: TimeDelta = TimeDelta::hours(24);
const HORIZON: TimeDelta = TimeDelta::days(7);
const PAST: TimeDelta = TimeDelta::days(2);

#[derive(Clone, Debug, PartialEq)]
pub struct Upcoming {
    pub event_id: String,
    pub calendar_id: String,
    pub title: String,
    pub location: Option<String>,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub reminders: Vec<i32>,
    pub synced: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Reminder<'a> {
    pub id: String,
    pub at: DateTime<Utc>,
    pub event: &'a Upcoming,
}

pub struct Agenda {
    pub events: Vec<Upcoming>,
    pub complete: bool,
}

pub fn agenda(database: &Database, now: DateTime<Utc>, viewer: Tz) -> Result<Agenda> {
    let limits = Limits::default();
    let spans = [HORIZON + LONGEST_LEAD, HORIZON, TimeDelta::days(1)];

    for (index, span) in spans.into_iter().enumerate() {
        let window = Window {
            start: now - PAST,
            end: now + span,
            viewer,
        };
        let rows = database.with(|connection| range::snapshot(connection, &window))?;

        match range::resolve(rows, &window, &limits) {
            Ok(found) => {
                return Ok(Agenda {
                    events: found
                        .items
                        .into_iter()
                        .filter_map(|item| upcoming(item, viewer))
                        .collect(),
                    complete: index == 0,
                });
            }
            Err(Error::InvalidRange(_)) => {}
            Err(error) => return Err(error),
        }
    }
    Err(Error::InvalidRange(
        "Too many occurrences to plan reminders.",
    ))
}

fn instant(all_day: bool, text: &str, viewer: Tz) -> Option<DateTime<Utc>> {
    if all_day {
        let date = NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()?;
        return Some(Zone::Floating.instant(date.and_time(Default::default()), viewer));
    }
    DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|value| value.to_utc())
}

fn upcoming(RangeItem { event, occurrence }: RangeItem, viewer: Tz) -> Option<Upcoming> {
    let content = event.content;

    Some(Upcoming {
        start: instant(content.all_day, &content.starts_at, viewer)?,
        end: instant(content.all_day, &content.ends_at, viewer)?,
        event_id: occurrence.map_or(event.id, |occurrence| occurrence.id),
        calendar_id: event.calendar_id,
        title: content.title,
        location: content.location,
        all_day: content.all_day,
        starts_at: content.starts_at,
        ends_at: content.ends_at,
        reminders: event.reminders.unwrap_or_default(),
        synced: event.reminders_synced,
    })
}

pub fn reminders(events: &[Upcoming], synced: bool, viewer: Tz) -> Vec<Reminder<'_>> {
    let mut found: Vec<_> = events
        .iter()
        .filter(|event| synced || !event.synced)
        .flat_map(|event| {
            event.reminders.iter().map(move |minutes| {
                let lead = TimeDelta::minutes((*minutes).into());
                let at = match NaiveDate::parse_from_str(&event.starts_at, "%Y-%m-%d") {
                    Ok(day) if event.all_day => {
                        Zone::Floating.instant(day.and_time(Default::default()) - lead, viewer)
                    }
                    _ => event.start - lead,
                };

                Reminder {
                    id: format!("{}@{}#{minutes}", event.event_id, event.starts_at),
                    at,
                    event,
                }
            })
        })
        .collect();

    found.sort_by(|left, right| (left.at, &left.id).cmp(&(right.at, &right.id)));
    found
}
