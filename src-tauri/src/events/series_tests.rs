mod exceptions;
mod ranges;
mod storage;

use chrono::{DateTime, NaiveDateTime};
use rusqlite::Connection;

use super::model::EventInput;
use super::range;
use super::repository as events;
use super::series::{self, Details, Override, SeriesException, SeriesInput};
use crate::calendars::model::{AccessLevel, ExternalCalendar, NewLocalCalendar};
use crate::calendars::repository as calendars;
use crate::database::{Error, migrations};
use crate::recurrence::{Limits, Recurrence, Schedule, Window, Zone};

const LOCAL: &str = "local-personal";

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

fn local(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
}

fn details(title: &str) -> Details {
    Details {
        title: title.to_owned(),
        location: None,
        description: None,
    }
}

fn timed(start: &str, zone: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: match zone {
            "UTC" => Zone::Utc,
            name => Zone::named(name).unwrap(),
        },
        seconds: 3_600,
    }
}

fn daily(schedule: Schedule) -> SeriesInput {
    SeriesInput {
        details: details("Standup"),
        schedule,
        recurrence: Recurrence {
            rule: Some("FREQ=DAILY;COUNT=5".to_owned()),
            ..Default::default()
        },
    }
}

fn window(start: &str, end: &str) -> Window {
    let instant = |text: &str| {
        DateTime::parse_from_rfc3339(&format!("{text}T00:00:00Z"))
            .unwrap()
            .to_utc()
    };
    Window {
        start: instant(start),
        end: instant(end),
        viewer: chrono_tz::UTC,
    }
}

fn single(starts_at: &str, ends_at: &str) -> EventInput {
    EventInput {
        title: "Single".to_owned(),
        starts_at: starts_at.to_owned(),
        ends_at: ends_at.to_owned(),
        ..Default::default()
    }
}

fn count(connection: &Connection, table: &str) -> u32 {
    connection
        .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
            row.get(0)
        })
        .unwrap()
}

fn range_of(connection: &Connection, start: &str, end: &str) -> range::RangeResult {
    range::list(connection, &window(start, end), &Limits::default()).unwrap()
}

fn floating(start: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: Zone::Floating,
        seconds: 3_600,
    }
}
