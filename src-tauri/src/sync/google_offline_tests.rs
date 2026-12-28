mod conflicts;
mod occurrences;

use std::sync::Arc;

use serde_json::{Value, json};

use super::conflicts::ConflictResolution;
use super::engine::SyncEngine;
use super::google_mutation_tests::Fixture;
use super::google_series_tests::{resolve, retry};
use crate::database::Database;
use crate::events::range_request::RangeRequest;
use crate::events::{range, series_edit_request, series_request};
use crate::providers::google::GoogleApi;
use crate::recurrence::Limits;

const CONFLICTS: &str = "SELECT count(*) FROM sync_conflicts";
const OCCURRENCES: &str = "SELECT count(*) FROM sync_outbox
    WHERE json_extract(mutation, '$.mutation.kind') = 'occurrence'";

fn unsent() -> (Fixture, String) {
    let fixture = Fixture::new();
    let request: series_request::SeriesRequest = serde_json::from_value(json!({
        "calendarId": fixture.calendar, "title": "Gym", "location": null, "description": null,
        "allDay": false, "startsAt": "2026-12-14T09:00:00.000Z",
        "endsAt": "2026-12-14T10:00:00.000Z", "timeZone": "Europe/Prague",
        "recurrence": {"frequency": "daily", "interval": 1,
            "end": {"kind": "afterCount", "count": 3}},
    }))
    .unwrap();
    let id = fixture
        .database
        .with(|connection| series_request::create(connection, &request))
        .unwrap()
        .series_id;
    (fixture, id)
}

fn shown(fixture: &Fixture) -> Vec<(String, String)> {
    let request: RangeRequest = serde_json::from_value(
        json!({"startDate": "2026-12-01", "endDate": "2027-01-01", "timeZone": "UTC"}),
    )
    .unwrap();
    let window = request.window(&Limits::default()).unwrap();
    let result = fixture
        .database
        .with(|connection| range::list(connection, &window, &Limits::default()))
        .unwrap();
    let mut shown: Vec<_> = result
        .items
        .iter()
        .map(|item| {
            let event = serde_json::to_value(item).unwrap()["event"].clone();
            (
                event["startsAt"].as_str().unwrap()[..16].to_owned(),
                event["title"].as_str().unwrap().to_owned(),
            )
        })
        .collect();
    shown.sort();
    shown
}

fn rows(expected: &[(&str, &str)]) -> Vec<(String, String)> {
    expected
        .iter()
        .map(|(start, title)| ((*start).to_owned(), (*title).to_owned()))
        .collect()
}

fn change(fixture: &Fixture, id: &str, day: u32, scope: &str, title: &str, hour: u32) -> bool {
    let request = serde_json::from_value(json!({
        "seriesId": id, "originalStart": format!("202612{day}T100000"),
        "expectedRevision": "0", "scope": scope, "timeZone": "Europe/Prague",
        "event": {"title": title, "location": null, "description": null, "allDay": false,
            "startsAt": format!("2026-12-{day}T{hour:02}:00:00.000Z"),
            "endsAt": format!("2026-12-{day}T{:02}:00:00.000Z", hour + 1)},
        "recurrence": null, "discardConfirmation": null,
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_edit_request::update(connection, &request))
        .is_ok()
}

fn remove(fixture: &Fixture, id: &str, day: u32, scope: &str) -> bool {
    let request = serde_json::from_value(json!({
        "seriesId": id, "originalStart": format!("202612{day}T100000"),
        "expectedRevision": "0", "scope": scope,
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_edit_request::delete(connection, &request))
        .is_ok()
}

fn instances(fixture: &Fixture) -> Vec<Value> {
    let remote = fixture.google.remote.lock().unwrap();
    remote
        .events
        .values()
        .filter(|event| event.get("recurringEventId").is_some())
        .cloned()
        .collect()
}

fn library(fixture: &Fixture) -> Vec<Value> {
    let today = chrono::NaiveDate::from_ymd_opt(2026, 12, 14).unwrap();
    fixture
        .database
        .with(|connection| range::library(connection, today))
        .unwrap()
        .iter()
        .map(|event| serde_json::to_value(event).unwrap())
        .collect()
}
