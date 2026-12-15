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

#[test]
fn imported_instances_show_the_rule_of_their_series() {
    let fixture = Fixture::new();
    series(&fixture);

    let recurrence = instance(&fixture, "14").occurrence.unwrap().recurrence;

    assert_eq!(
        serde_json::to_value(recurrence).unwrap(),
        json!({"frequency": "weekly", "interval": 1, "weekdays": ["monday"],
            "end": {"kind": "afterCount", "count": 4}})
    );
}

#[test]
fn a_rule_the_editor_cannot_show_in_full_is_not_offered_for_editing() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = json!(["RRULE:FREQ=WEEKLY;BYSETPOS=1;BYDAY=MO"]);
    fixture.google.seed(master);
    fixture.execute("DELETE FROM series_masters");
    fixture.sync();

    let occurrence = instance(&fixture, "14").occurrence.unwrap();
    assert_eq!(occurrence.recurrence, None);
}

#[test]
fn changing_the_rule_of_all_events_patches_the_series() {
    let fixture = Fixture::new();
    series(&fixture);

    change_rule(&fixture, &instance(&fixture, "14"), "series", daily(3));
    assert_eq!(
        days(&fixture),
        ["2026-12-07", "2026-12-08", "2026-12-09"],
        "the new pattern is shown before it reaches Google"
    );
    fixture.sync();

    assert_eq!(
        fixture.google.event("weekly")["recurrence"],
        json!(["RRULE:FREQ=DAILY;COUNT=3"])
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn a_rule_change_that_would_drop_changed_occurrences_writes_nothing() {
    for scope in ["series", "following"] {
        let fixture = Fixture::new();
        series(&fixture);
        exceptions(&fixture);
        let writes = fixture.google.writes();

        change_rule(&fixture, &instance(&fixture, "14"), scope, daily(3));
        fixture.sync();

        assert_eq!(fixture.google.writes(), writes, "{scope}");
        assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    }
}

#[test]
fn queued_series_edits_and_deletions_show_before_they_are_sent() {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &instance(&fixture, "21"),
        "following",
        "Planning",
        11,
    );

    let titles: Vec<_> = shown(&fixture)
        .into_iter()
        .map(|(_, title, _)| title)
        .collect();
    assert_eq!(titles, ["Standup", "Standup", "Planning", "Planning"]);
    assert_eq!(
        instance(&fixture, "28").content.starts_at,
        "2026-12-28T11:00:00.000Z"
    );

    fixture.execute("DELETE FROM sync_outbox");
    delete(&fixture, &instance(&fixture, "14"), "series");
    assert!(shown(&fixture).is_empty());
}

#[test]
fn a_series_created_offline_is_shown_then_reaches_google_once() {
    let fixture = Fixture::new();
    fixture
        .database
        .with(|connection| series_request::create(connection, &request(&fixture, 3)))
        .unwrap();

    assert_eq!(
        shown(&fixture),
        ["14", "15", "16"].map(|day| (format!("2026-12-{day}"), "Gym".to_owned(), true))
    );

    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    retry(&fixture);

    let masters = fixture
        .google
        .remote
        .lock()
        .unwrap()
        .events
        .values()
        .filter(|event| event.get("recurrence").is_some())
        .count();
    assert_eq!(masters, 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn an_existing_event_becomes_a_series_without_being_replaced() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture
        .database
        .with(|connection| series_request::repeat(connection, &event.id, &request(&fixture, 3)))
        .unwrap();
    assert_eq!(days(&fixture), ["2026-12-14", "2026-12-15", "2026-12-16"]);
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    retry(&fixture);

    let remote = fixture.google.event(&remote_id(&event));
    assert_eq!(remote["recurrence"], json!(["RRULE:FREQ=DAILY;COUNT=3"]));
    assert_eq!(remote["start"]["timeZone"], "UTC");
    let requests = fixture.google.remote.lock().unwrap().requests.clone();
    assert!(!requests.iter().any(|method| method == "DELETE"));
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn an_event_not_yet_in_google_is_created_already_repeating() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture
        .database
        .with(|connection| series_request::repeat(connection, &event.id, &request(&fixture, 2)))
        .unwrap();
    fixture
        .database
        .with(|connection| repository::update(connection, &event.id, input(None, "Renamed", 9)))
        .unwrap();

    fixture.sync();

    let remote = fixture.google.event(&remote_id(&event));
    assert_eq!(remote["summary"], "Renamed");
    assert_eq!(remote["recurrence"], json!(["RRULE:FREQ=DAILY;COUNT=2"]));
}

fn conflicting(scope: &str, deletion: bool) -> Fixture {
    let fixture = Fixture::new();
    series(&fixture);
    let target = instance(&fixture, "14");
    if deletion {
        delete(&fixture, &target, scope);
    } else {
        edit(&fixture, &target, scope, "Planning", 9);
    }
    let remote = fixture.google.event("weekly_20261214");
    fixture.google.seed(remote);
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    fixture
}

#[test]
fn keeping_a_series_edit_applies_it_at_its_original_scope() {
    let fixture = conflicting("series", false);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);

    assert_eq!(fixture.google.event("weekly")["summary"], "Planning");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn keeping_a_series_deletion_removes_the_whole_series() {
    let fixture = conflicting("series", true);

    resolve(&fixture, ConflictResolution::KeepLocal);
    retry(&fixture);

    assert!(
        !fixture
            .google
            .remote
            .lock()
            .unwrap()
            .events
            .contains_key("weekly")
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn using_google_drops_a_series_change_without_writing() {
    let fixture = conflicting("following", false);
    let writes = fixture.google.writes();

    resolve(&fixture, ConflictResolution::UseRemote);
    retry(&fixture);

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}
