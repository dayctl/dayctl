mod conflicts;
mod offline;
mod rules;

use serde_json::{Value, json};

use super::conflicts::ConflictResolution;
use super::google_mutation_tests::{Fixture, input, remote_id};
use super::google_series_tests::{delete, edit, exceptions, resolve, retry, series};
use crate::events::model::Event;
use crate::events::range_request::RangeRequest;
use crate::events::{range, repository, series_edit_request, series_request};
use crate::recurrence::Limits;

fn shown(fixture: &Fixture) -> Vec<(String, String, bool)> {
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
            let item = serde_json::to_value(item).unwrap();
            let event = &item["event"];
            (
                event["startsAt"].as_str().unwrap()[..10].to_owned(),
                event["title"].as_str().unwrap().to_owned(),
                item["occurrence"]["pending"] == true,
            )
        })
        .collect();
    shown.sort();
    shown
}

fn days(fixture: &Fixture) -> Vec<String> {
    shown(fixture).into_iter().map(|(day, ..)| day).collect()
}

fn listed(fixture: &Fixture, id: &str) -> Event {
    fixture
        .database
        .with(repository::list)
        .unwrap()
        .into_iter()
        .find(|event| event.id == id)
        .unwrap()
}

fn daily(count: u32) -> Value {
    json!({"frequency": "daily", "interval": 1, "end": {"kind": "afterCount", "count": count}})
}

fn request(fixture: &Fixture, count: u32) -> series_request::SeriesRequest {
    serde_json::from_value(json!({
        "calendarId": fixture.calendar, "title": "Gym", "location": null, "description": null,
        "allDay": false, "startsAt": "2026-12-14T09:00:00.000Z",
        "endsAt": "2026-12-14T10:00:00.000Z", "timeZone": "UTC", "recurrence": daily(count),
    }))
    .unwrap()
}

fn change_rule(fixture: &Fixture, instance: &Event, scope: &str, recurrence: Value) {
    let day = &instance.content.starts_at[..10];
    let occurrence = instance.occurrence.as_ref().unwrap();
    let request = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": scope, "timeZone": "UTC",
        "event": {"title": "Standup", "location": "Room", "description": null, "allDay": false,
            "startsAt": format!("{day}T09:00:00.000Z"), "endsAt": format!("{day}T10:00:00.000Z")},
        "recurrence": recurrence, "discardConfirmation": null,
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_edit_request::update(connection, &request))
        .unwrap();
}

fn instance(fixture: &Fixture, day: &str) -> Event {
    let id = fixture.linked(&format!("weekly_202612{day}")).id;
    listed(fixture, &id)
}
