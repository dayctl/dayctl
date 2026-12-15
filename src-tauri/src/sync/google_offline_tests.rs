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

#[test]
fn single_occurrences_of_an_unsent_series_change_offline_then_reach_google() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    assert!(change(&fixture, &id, 15, "occurrence", "Run", 12));
    assert!(remove(&fixture, &id, 16, "occurrence"));
    assert_eq!(fixture.count(OCCURRENCES), 2);
    let expected = rows(&[("2026-12-14T09:00", "Gym"), ("2026-12-15T12:00", "Run")]);
    assert_eq!(shown(&fixture), expected);
    assert_eq!(fixture.google.writes(), 0);

    let restarted = Arc::new(Database::new(fixture.database_path()));
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    SyncEngine::with_api(restarted, api)
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();
    fixture.sync();

    fixture.assert_settled();
    assert_eq!(shown(&fixture), expected);
    let remote = instances(&fixture);
    assert_eq!(remote.len(), 3);
    let second = remote
        .iter()
        .find(|event| event["summary"] == "Run")
        .unwrap();
    assert_eq!(second["start"]["dateTime"], "2026-12-15T12:00:00.000Z");
    assert_eq!(
        remote
            .iter()
            .filter(|event| event["status"] == "cancelled")
            .count(),
        1
    );
}

#[test]
fn queued_occurrence_changes_wait_while_the_series_cannot_be_created() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.refuse(Some(400));
    fixture.sync();
    fixture.sync();

    assert_eq!(fixture.count(OCCURRENCES), 1);
    assert!(instances(&fixture).is_empty());
    assert_eq!(fixture.count(CONFLICTS), 0);
}

#[test]
fn a_lost_creation_response_still_applies_the_occurrence_change_once() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    retry(&fixture);
    retry(&fixture);

    fixture.assert_settled();
    assert_eq!(instances(&fixture).len(), 3);
    assert_eq!(
        instances(&fixture)
            .iter()
            .filter(|event| event["summary"] == "Swim")
            .count(),
        1
    );
}

#[test]
fn an_occurrence_changed_elsewhere_is_not_overwritten() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut other = instances(&fixture)
        .into_iter()
        .find(|event| {
            event["originalStartTime"]["dateTime"]
                .as_str()
                .unwrap()
                .starts_with("2026-12-15")
        })
        .unwrap();
    other["summary"] = json!("Elsewhere");
    let other_id = other["id"].as_str().unwrap().to_owned();
    fixture.google.seed(other);

    retry(&fixture);
    retry(&fixture);

    assert_eq!(fixture.google.event(&other_id)["summary"], "Elsewhere");
    assert_eq!(fixture.count(CONFLICTS), 1);
}

#[test]
fn changes_that_would_misplace_a_queued_occurrence_change_are_refused() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));

    assert!(!change(&fixture, &id, 14, "series", "Later", 13));
    assert!(!change(&fixture, &id, 15, "following", "Later", 11));
    assert!(!remove(&fixture, &id, 15, "following"));
    assert!(remove(&fixture, &id, 15, "series"));
    assert_eq!(fixture.count(OCCURRENCES), 0);
    fixture.sync();
    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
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

#[test]
fn search_and_timeline_list_an_unsent_series_by_its_occurrences() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));

    let listed = library(&fixture);

    assert_eq!(
        listed.len(),
        3,
        "the queued series event itself is not listed"
    );
    assert_eq!(listed[1]["id"], format!("{id}/20261215T100000"));
    assert_eq!(listed[1]["title"], "Swim");
    assert_eq!(listed[1]["occurrence"]["seriesId"], id);
    assert_eq!(listed[1]["occurrence"]["pending"], true);
    assert!(listed.iter().all(|event| event["syncState"] == "pending"));

    fixture.sync();

    let listed = library(&fixture);
    assert_eq!(listed.len(), 3);
    assert!(listed.iter().all(|event| event.get("syncState").is_none()));
}

#[test]
fn a_failed_occurrence_change_is_reported_on_that_occurrence_only() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.execute(
        "UPDATE sync_outbox SET status = 'failed'
         WHERE json_extract(mutation, '$.mutation.kind') = 'occurrence'",
    );

    let states: Vec<_> = library(&fixture)
        .iter()
        .map(|event| event["syncState"].as_str().unwrap().to_owned())
        .collect();

    assert_eq!(states, ["pending", "failed", "pending"]);
}

#[test]
fn keeping_the_local_series_keeps_its_queued_occurrence_changes() {
    let (fixture, id) = unsent();
    assert!(change(&fixture, &id, 15, "occurrence", "Swim", 11));
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut master = fixture
        .google
        .remote
        .lock()
        .unwrap()
        .events
        .values()
        .find(|event| event.get("recurrence").is_some())
        .cloned()
        .unwrap();
    master["summary"] = json!("Elsewhere");
    fixture.google.seed(master);
    retry(&fixture);
    assert_eq!(fixture.count(CONFLICTS), 1);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);
    retry(&fixture);

    fixture.assert_settled();
    assert!(
        instances(&fixture)
            .iter()
            .any(|event| event["summary"] == "Swim")
    );
}
