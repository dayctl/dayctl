mod creation;
mod rules;

use std::path::PathBuf;

use chrono::NaiveDate;
use rusqlite::Connection;
use serde_json::{Value, json};
use uuid::Uuid;

use super::range::{self, RangeResult};
use super::range_request::RangeRequest;
use super::series_request::{self, SeriesRequest};
use crate::database::{Database, Error, migrations};
use crate::recurrence::{Limits, RecurrenceConfig, Schedule, Zone};

pub(super) const LOCAL: &str = "local-personal";

pub(super) struct TempDatabase(PathBuf);

impl TempDatabase {
    pub(super) fn new() -> Self {
        let directory = std::env::temp_dir().join(format!("dayctl-series-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        Self(directory)
    }

    pub(super) fn open(&self) -> Database {
        Database::new(self.0.join("dayctl.sqlite3"))
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(super) fn memory() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

pub(super) fn series_request(overrides: Value) -> SeriesRequest {
    let mut base = json!({
        "calendarId": LOCAL,
        "title": "Standup",
        "allDay": false,
        "startsAt": "2026-03-23T08:00:00.000Z",
        "endsAt": "2026-03-23T08:30:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "never" } },
    });
    for (key, value) in overrides.as_object().unwrap() {
        base[key] = value.clone();
    }
    serde_json::from_value(base).unwrap()
}

pub(super) fn all_day(start: &str, end: &str, recurrence: Value) -> SeriesRequest {
    series_request(json!({
        "allDay": true,
        "startsAt": start,
        "endsAt": end,
        "recurrence": recurrence,
    }))
}

pub(super) fn query(connection: &Connection, start: &str, end: &str, zone: &str) -> RangeResult {
    let limits = Limits::default();
    let request: RangeRequest =
        serde_json::from_value(json!({ "startDate": start, "endDate": end, "timeZone": zone }))
            .unwrap();
    let window = request.window(&limits).unwrap();
    range::resolve(
        range::snapshot(connection, &window).unwrap(),
        &window,
        &limits,
    )
    .unwrap()
}

pub(super) fn starts(result: &RangeResult) -> Vec<String> {
    result
        .items
        .iter()
        .map(|item| item.event.content.starts_at.clone())
        .collect()
}

pub(super) fn count(connection: &Connection, table: &str) -> i64 {
    connection
        .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
            row.get(0)
        })
        .unwrap()
}
