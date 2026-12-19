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

fn assert_following_blocked(fixture: &Fixture) {
    let events = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();
    fixture.sync();
    assert_eq!(fixture.google.remote.lock().unwrap().events, events);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn imported_instances_offer_series_scopes() {
    let fixture = Fixture::new();
    series(&fixture);

    let occurrence = fixture.linked("weekly_20261214").occurrence.unwrap();

    assert_eq!(occurrence.original_start, "20261214T090000");
    assert_eq!(occurrence.series_id, fixture.linked("weekly_20261214").id);
}

#[test]
fn editing_all_events_patches_only_what_changed_on_the_series() {
    let fixture = Fixture::new();
    series(&fixture);

    let instance = fixture.linked("weekly_20261214");
    edit(&fixture, &instance, "series", "Daily sync", 11);
    fixture.sync();

    let master = fixture.google.event("weekly");
    assert_eq!(master["summary"], "Daily sync");
    assert_eq!(master["start"]["dateTime"], "2026-12-07T11:00:00.000Z");
    assert_eq!(master["start"]["timeZone"], "Europe/Prague");
    assert_eq!(master["attendees"][0]["email"], "guest@example.com");
    assert_eq!(master["recurrence"], json!(["RRULE:FREQ=WEEKLY;COUNT=4"]));
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn a_series_change_cannot_move_to_another_day() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut instance = fixture.linked("weekly_20261214");
    instance.content.starts_at = "2026-12-15T09:00:00.000Z".into();
    let occurrence = instance.occurrence.as_ref().unwrap();
    let request = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": "series", "timeZone": "UTC",
        "event": {"title": "Standup", "location": null, "description": null, "allDay": false,
            "startsAt": "2026-12-15T09:00:00.000Z", "endsAt": "2026-12-15T10:00:00.000Z"},
        "recurrence": null, "discardConfirmation": null,
    }))
    .unwrap();

    let refused = fixture
        .database
        .with(|connection| series_edit_request::update(connection, &request));

    assert!(refused.is_err());
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn following_changes_remain_pending_without_creating_a_replacement() {
    let fixture = Fixture::new();
    series(&fixture);
    let instance = fixture.linked("weekly_20261221");
    edit(&fixture, &instance, "following", "Planning", 9);

    assert_following_blocked(&fixture);
}

#[test]
fn following_changes_with_extra_dates_are_refused_before_any_write() {
    let fixture = Fixture::new();
    series(&fixture);
    let rules = json!(["RRULE:FREQ=WEEKLY;COUNT=4", "RDATE:20261230T090000Z"]);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = rules.clone();
    fixture.google.seed(master);
    let writes = fixture.google.writes();

    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        11,
    );
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.google.event("weekly")["recurrence"], rules);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    let kept = fixture.database.with(|connection| {
        let (id, revision): (String, String) =
            connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })?;
        let record = super::conflicts::load_for_resolution(connection, &id, &revision)?;
        let choice = super::conflicts::ConflictResolution::KeepBoth;
        super::conflicts::apply(connection, &record, &revision, choice, None)
    });
    assert!(kept.is_err());
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn following_changes_with_extra_dates_are_preserved() {
    let fixture = Fixture::new();
    series(&fixture);
    let mut master = fixture.google.event("weekly");
    master["recurrence"] = json!([
        "RRULE:FREQ=WEEKLY;UNTIL=20261228T090000Z",
        "RDATE:20261209T090000Z,20261223T090000Z",
        "EXDATE:20261207T090000Z,20261228T090000Z"
    ]);
    fixture.google.seed(master);

    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    assert_following_blocked(&fixture);
}

#[test]
fn deleting_following_events_is_preserved_as_a_conflict() {
    let fixture = Fixture::new();
    series(&fixture);

    delete(&fixture, &fixture.linked("weekly_20261221"), "following");
    assert_following_blocked(&fixture);
}

#[test]
fn deleting_all_events_deletes_the_series_once() {
    let fixture = Fixture::new();
    series(&fixture);

    delete(&fixture, &fixture.linked("weekly_20261214"), "series");
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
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
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn an_instance_change_waits_for_an_earlier_series_change() {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "series",
        "Renamed",
        9,
    );
    edit(
        &fixture,
        &fixture.linked("weekly_20261221"),
        "occurrence",
        "Just once",
        9,
    );

    fixture.google.refuse(Some(503));
    fixture.sync();
    fixture.google.refuse(None);
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL WHERE mutation NOT LIKE '%series%'");
    fixture.sync();

    assert_eq!(
        fixture.google.event("weekly_20261221")["summary"],
        "Standup"
    );
    retry(&fixture);
    assert_eq!(fixture.google.event("weekly")["summary"], "Renamed");
}

#[test]
fn a_new_series_is_created_once_and_its_placeholder_removed() {
    let fixture = Fixture::new();
    let request = serde_json::from_value(json!({
        "calendarId": fixture.calendar, "title": "Gym", "location": null, "description": null,
        "allDay": false, "startsAt": "2026-12-08T07:00:00.000Z",
        "endsAt": "2026-12-08T08:00:00.000Z", "timeZone": "Europe/Prague",
        "recurrence": {"frequency": "daily", "interval": 2, "end": {"kind": "never"}},
    }))
    .unwrap();
    fixture
        .database
        .with(|connection| series_request::create(connection, &request))
        .unwrap();

    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    retry(&fixture);

    let master = fixture.google.only_event();
    assert_eq!(master["recurrence"], json!(["RRULE:FREQ=DAILY;INTERVAL=2"]));
    assert_eq!(master["start"]["timeZone"], "Europe/Prague");
    let events = fixture.database.with(repository::list).unwrap();
    assert!(events.is_empty(), "instances come from Google's expansion");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
}

#[test]
fn an_edit_sends_only_the_changed_properties() {
    let fixture = Fixture::new();
    let long = "x".repeat(20_000);
    fixture.google.seed(json!({
        "id": "long", "summary": "Imported", "description": format!("{long}\n"),
        "colorId": "5", "visibility": "private",
    }));
    fixture.sync();
    let event = fixture.linked("long");

    let mut moved = event.content.clone();
    moved.starts_at = "2026-12-15T09:00:00.000Z".into();
    moved.ends_at = "2026-12-15T10:00:00.000Z".into();
    moved.description = Some(long.clone());

    let mut remote = fixture.google.event("long");
    remote["location"] = json!("Added in Google");
    let etag = remote["etag"].clone();
    fixture
        .google
        .remote
        .lock()
        .unwrap()
        .events
        .insert("long".into(), remote);
    fixture.update(&event.id, moved);
    fixture.sync();

    let remote = fixture.google.event("long");
    assert_ne!(remote["etag"], etag);
    assert_eq!(remote["description"], format!("{long}\n"));
    assert_eq!(remote["location"], "Added in Google");
    assert_eq!(remote["colorId"], "5");
}

#[test]
fn an_unreadable_event_is_reported_without_hiding_the_rest_or_moving_the_cursor() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "good", "summary": "Good"}));
    fixture.google.seed(json!({"id": "bad", "summary": "Bad",
        "start": {"dateTime": "not-a-time"}, "end": {"dateTime": "not-a-time"}}));

    fixture.sync();

    assert_eq!(fixture.imported("Good").content.title, "Good");
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendar_sync_state WHERE sync_token IS NULL
             AND last_success_at IS NULL AND last_error_code = 'invalid_timestamp'"
        ),
        1
    );
}

#[test]
fn a_repeated_page_token_stops_the_import_without_saving_a_cursor() {
    let fixture = Fixture::new();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let base = format!("http://{}/calendar/v3/", server.server_addr());
    let worker = std::thread::spawn(move || {
        for _ in 0..2 {
            let request = server.recv().unwrap();
            let body = r#"{"items":[],"nextPageToken":"same"}"#;
            request
                .respond(tiny_http::Response::from_string(body))
                .unwrap();
        }
    });
    let api = crate::providers::google::GoogleApi::with_base_url(&base, false).unwrap();
    let engine = super::engine::SyncEngine::with_api(fixture.database.clone(), api);

    engine
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();

    worker.join().unwrap();
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendar_sync_state WHERE sync_token IS NULL
             AND last_error_code = 'invalid_page_token'"
        ),
        1
    );
}

#[test]
fn a_healthy_calendar_does_not_hide_a_failing_one() {
    let fixture = Fixture::new();
    fixture.execute(&format!(
        "INSERT INTO calendars (id, name, color, source, account_id, provider_calendar_id, access_level,
         sync_enabled, created_at, updated_at) SELECT 'broken', 'Broken', color, source, account_id,
         'broken', access_level, 1, created_at, updated_at FROM calendars WHERE id = '{}'",
        fixture.calendar
    ));
    fixture.execute(&format!(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, last_error_code, last_success_at)
         VALUES ('broken', '{}', 'invalid_timestamp', '2026-12-01T00:00:00.000Z')",
        fixture.account
    ));
    fixture.execute(
        "UPDATE calendar_sync_state SET retry_after = '2999-01-01T00:00:00.000Z'
         WHERE calendar_id = 'broken'",
    );

    fixture.sync();

    let accounts = fixture
        .database
        .with(crate::accounts::repository::list)
        .unwrap();
    let account = &accounts[0];
    assert_eq!(account.status, "connected");
    assert_eq!(
        (account.calendar_count, account.failed_calendar_count),
        (2, 1)
    );
    assert_eq!(
        account.sync_error.as_deref(),
        Some("Some events could not be imported.")
    );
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

fn split_second(fixture: &Fixture) {
    edit(
        fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
}

#[test]
fn following_changes_with_existing_exceptions_are_preserved_as_conflicts() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    split_second(&fixture);

    assert_following_blocked(&fixture);
}

#[test]
fn following_changes_are_rejected_before_interrupted_writes() {
    for write in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            split_second(&fixture);
            fixture.google.remote.lock().unwrap().interrupt = Some((write, applied));

            assert_following_blocked(&fixture);
        }
    }
}

#[test]
fn following_changes_remain_blocked_without_saved_progress() {
    let fixture = Fixture::new();
    series(&fixture);
    split_second(&fixture);
    fixture.execute("UPDATE sync_outbox SET progress = NULL");
    assert_following_blocked(&fixture);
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

#[test]
fn keep_local_cannot_restart_a_blocked_following_change() {
    let fixture = Fixture::new();
    series(&fixture);
    split_second(&fixture);
    assert_following_blocked(&fixture);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);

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
    assert!(matches!(
        fixture.engine.resolve_with_credential(
            &id,
            &revision,
            super::conflicts::ConflictResolution::KeepLocal,
            "token",
        ),
        Err(crate::database::Error::Invalid(_))
    ));
}

#[test]
fn a_later_start_time_keeps_the_last_occurrence_of_a_series_with_an_end_date() {
    for scope in ["series", "following"] {
        let fixture = Fixture::new();
        series(&fixture);
        let mut master = fixture.google.event("weekly");
        master["recurrence"] = json!(["RRULE:FREQ=WEEKLY;UNTIL=20261228T090000Z"]);
        fixture.google.seed(master);
        let instance = fixture.linked("weekly_20261214");

        edit(&fixture, &instance, scope, "Standup", 11);
        if scope == "following" {
            assert_following_blocked(&fixture);
            continue;
        }
        fixture.sync();

        let changed = fixture.google.event("weekly");
        assert_eq!(
            changed["recurrence"],
            json!(["RRULE:FREQ=WEEKLY;UNTIL=20261228T110000Z"]),
            "{scope}"
        );
    }
}

#[test]
fn a_new_time_for_all_events_is_refused_when_single_events_were_changed() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    let writes = fixture.google.writes();
    let instance = fixture.linked("weekly_20261214");

    edit(&fixture, &instance, "series", "Standup", 11);
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn a_weekly_instance_moves_to_the_afternoon_twice_and_refuses_a_stale_revision() {
    let fixture = Fixture::new();
    series(&fixture);
    let before = fixture.linked("weekly_20261214");

    edit(&fixture, &before, "occurrence", "Standup", 16);
    edit(&fixture, &before, "occurrence", "Standup", 17);
    fixture.sync();
    assert_eq!(
        fixture.google.event("weekly_20261214")["start"]["dateTime"],
        "2026-12-14T17:00:00.000Z"
    );
    assert_eq!(
        fixture.google.event("weekly_20261221")["start"]["dateTime"],
        "2026-12-21T09:00:00Z"
    );

    let occurrence = before.occurrence.as_ref().unwrap();
    let stale = serde_json::from_value(json!({
        "seriesId": occurrence.series_id, "originalStart": occurrence.original_start,
        "expectedRevision": occurrence.revision, "scope": "occurrence", "timeZone": "UTC",
        "event": {"title": "Standup", "allDay": false,
            "startsAt": "2026-12-14T16:00:00.000Z", "endsAt": "2026-12-14T17:00:00.000Z"},
    }))
    .unwrap();
    let refused = fixture
        .database
        .with(|connection| series_edit_request::update(connection, &stale))
        .unwrap_err();
    assert!(format!("{refused:?}").contains("Stale"), "{refused:?}");
}
