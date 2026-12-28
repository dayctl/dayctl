mod following;
mod imports;
mod whole_series;

use serde_json::json;

use super::google_mutation_tests::Fixture;
use crate::events::model::Event;
use crate::events::repository;
use crate::events::{series_edit_request, series_request};

pub(super) fn series(fixture: &Fixture) {
    fixture.google.seed(json!({
        "id": "weekly", "summary": "Standup", "location": "Room",
        "recurrence": ["RRULE:FREQ=WEEKLY;COUNT=4"],
        "attendees": [{"email": "guest@example.com"}],
        "start": {"dateTime": "2026-12-07T09:00:00Z", "timeZone": "Europe/Prague"},
        "end": {"dateTime": "2026-12-07T10:00:00Z", "timeZone": "Europe/Prague"},
    }));
    for day in ["07", "14", "21", "28"] {
        fixture.google.seed(json!({
            "id": format!("weekly_202612{day}"), "summary": "Standup", "location": "Room",
            "recurringEventId": "weekly",
            "originalStartTime": {"dateTime": format!("2026-12-{day}T09:00:00Z")},
            "start": {"dateTime": format!("2026-12-{day}T09:00:00Z")},
            "end": {"dateTime": format!("2026-12-{day}T10:00:00Z")},
        }));
    }
    fixture.sync();
}

pub(super) fn edit(fixture: &Fixture, instance: &Event, scope: &str, title: &str, hour: u8) {
    let day = &instance.content.starts_at[..10];
    let occurrence = instance.occurrence.as_ref().unwrap();
    let request = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": scope, "timeZone": "UTC",
        "event": {"title": title, "location": "Room", "description": null, "allDay": false,
            "startsAt": format!("{day}T{hour:02}:00:00.000Z"),
            "endsAt": format!("{day}T{:02}:00:00.000Z", hour + 1)},
        "recurrence": null, "discardConfirmation": null,
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_edit_request::update(connection, &request))
        .unwrap();
}

pub(super) fn delete(fixture: &Fixture, instance: &Event, scope: &str) {
    let occurrence = instance.occurrence.as_ref().unwrap();
    let request = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": scope,
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_edit_request::delete(connection, &request))
        .unwrap();
}

pub(super) fn retry(fixture: &Fixture) {
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.sync();
}

pub(super) fn resolve(fixture: &Fixture, resolution: super::conflicts::ConflictResolution) {
    let (id, revision): (String, String) = fixture
        .database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?,
            )
        })
        .unwrap();
    fixture
        .engine
        .resolve_with_credential(&id, &revision, resolution, "token")
        .unwrap();
}

fn assert_following_blocked(fixture: &Fixture) {
    let events = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();
    fixture.sync();
    assert_eq!(fixture.google.remote.lock().unwrap().events, events);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

pub(super) fn exceptions(fixture: &Fixture) {
    let mut moved = fixture.google.event("weekly_20261221");
    moved["summary"] = json!("Retro");
    moved["start"] = json!({"dateTime": "2026-12-22T15:00:00Z"});
    moved["end"] = json!({"dateTime": "2026-12-22T16:30:00Z"});
    fixture.google.seed(moved);
    let mut cancelled = fixture.google.event("weekly_20261228");
    cancelled["status"] = json!("cancelled");
    fixture.google.seed(cancelled.clone());
    fixture
        .google
        .remote
        .lock()
        .unwrap()
        .events
        .get_mut("weekly_20261228")
        .unwrap()["status"] = json!("cancelled");
}
