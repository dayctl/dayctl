mod benchmark;
mod recurring;
mod windows;

use rusqlite::Connection;
use serde_json::{Value, json};

use super::model::EventInput;
use super::range::{self, RangeResult};
use super::range_request::RangeRequest;
use super::repository as events;
use super::series::{self, Details, SeriesInput};
use crate::database::{Error, migrations};
use crate::recurrence::{Limits, Recurrence, Schedule, Zone};

const LOCAL: &str = "local-personal";

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

fn request(start: &str, end: &str, zone: &str) -> RangeRequest {
    serde_json::from_value(json!({ "startDate": start, "endDate": end, "timeZone": zone })).unwrap()
}

fn add(connection: &mut Connection, all_day: bool, starts: &str, ends: &str) -> String {
    events::create(
        connection,
        EventInput {
            title: "Event".to_owned(),
            all_day,
            starts_at: starts.to_owned(),
            ends_at: ends.to_owned(),
            ..Default::default()
        },
    )
    .unwrap()
    .id
}

fn query(connection: &Connection, start: &str, end: &str, zone: &str) -> RangeResult {
    let limits = Limits::default();
    let window = request(start, end, zone).window(&limits).unwrap();
    range::list(connection, &window, &limits).unwrap()
}

fn ids(result: &RangeResult) -> Vec<&str> {
    result
        .items
        .iter()
        .map(|item| item.event.id.as_str())
        .collect()
}
