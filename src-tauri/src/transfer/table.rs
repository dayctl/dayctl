mod rows;
pub use rows::row;
use rows::{cell, input, optional};

mod mapping;
mod moments;
pub use mapping::Mapping;
use moments::{Moment, moment};

use chrono::{NaiveTime, TimeDelta};
use chrono_tz::Tz;

use super::Refusal;
use crate::events::portable::{Portable, PortableContent};
use crate::events::series::{Details, SeriesInput};
use crate::providers::icalendar::digest;
use crate::recurrence::{self, Recurrence, Schedule, Zone};

pub const HEADERS: [&str; 9] = [
    "Title",
    "Start",
    "End",
    "All day",
    "Location",
    "Description",
    "Repeats",
    "Time zone",
    "UID",
];

#[derive(Clone, Copy)]
pub struct TableLimits {
    pub rows: usize,
    pub columns: usize,
}

impl Default for TableLimits {
    fn default() -> Self {
        Self {
            rows: 20_001,
            columns: 64,
        }
    }
}

impl TableLimits {
    pub fn add(self, rows: &mut Vec<Vec<String>>, row: Vec<String>) -> Result<(), Refusal> {
        if row.iter().all(|cell| cell.trim().is_empty()) {
            return Ok(());
        }
        if rows.len() >= self.rows || row.len() > self.columns {
            return Err(Refusal::TooLarge);
        }
        rows.push(row);
        Ok(())
    }
}

pub fn read(row: &[String], mapping: &Mapping, viewer: Tz) -> Result<Portable, &'static str> {
    let at = |column| cell(row, column);
    let order = mapping.date_order;
    let zone_name = at(mapping.time_zone);
    let zone = if zone_name.is_empty() {
        viewer
    } else {
        crate::providers::windows_zones::zone(zone_name).ok_or("The time zone is not known.")?
    };
    let start = moment(at(mapping.start), at(mapping.start_time), order)
        .ok_or("The start date could not be read.")?;
    let end_day = match at(mapping.end) {
        "" if !at(mapping.end_time).is_empty() => at(mapping.start),
        day => day,
    };
    let end = match (end_day, at(mapping.end_time)) {
        ("", _) => None,
        (day, clock) => Some(moment(day, clock, order).ok_or("The end date could not be read.")?),
    };
    let flagged = matches!(
        at(mapping.all_day).to_ascii_lowercase().as_str(),
        "true" | "yes" | "y" | "1" | "x"
    );
    let local = |moment: &Moment| match moment {
        Moment::Date(date) => date.and_time(NaiveTime::MIN),
        Moment::Local(local) => *local,
        Moment::Instant(instant) => instant.with_timezone(&zone).naive_local(),
    };
    let schedule = if flagged || matches!(start, Moment::Date(_)) {
        let first = local(&start).date();
        let last = end.as_ref().map_or(first, |end| local(end).date());
        Schedule::AllDay {
            start: first,
            days: u32::try_from((last - first).num_days() + 1)
                .map_err(|_| "The event ends before it starts.")?,
        }
    } else {
        let named = Zone::Named(zone);
        let instant = |moment: &Moment| match moment {
            Moment::Instant(instant) => *instant,
            other => named.instant(local(other), zone),
        };
        let first = instant(&start);
        let last = end.as_ref().map_or(first + TimeDelta::hours(1), instant);
        Schedule::Timed {
            start: local(&start),
            zone: named,
            seconds: u32::try_from((last - first).num_seconds())
                .map_err(|_| "The event ends before it starts.")?,
        }
    };
    let details = Details {
        title: optional(at(mapping.title)).unwrap_or_else(|| "(No title)".to_owned()),
        location: optional(at(mapping.location)),
        description: optional(at(mapping.description)),
    };
    let rule = at(mapping.repeats);
    let content = if rule.is_empty() {
        PortableContent::Event(input(&details, &schedule, zone))
    } else {
        let recurrence = Recurrence {
            rule: Some(rule.to_owned()),
            ..Recurrence::default()
        };
        let recurrence = schedule
            .validate()
            .and_then(|()| recurrence::validate(&schedule, &recurrence))
            .map_err(|_| "The repeat rule is not supported.")?;
        PortableContent::Series(
            Box::new(SeriesInput {
                details,
                schedule,
                recurrence,
            }),
            Vec::new(),
        )
    };
    let uid = optional(at(mapping.uid)).unwrap_or_else(|| {
        let key = format!("{content:?}");
        format!("{}@table.dayctl", digest(key.as_bytes()))
    });
    if uid.len() > 1024 {
        return Err("The identifier is too long.");
    }
    Ok(Portable {
        uid,
        content,
        guests: false,
    })
}
