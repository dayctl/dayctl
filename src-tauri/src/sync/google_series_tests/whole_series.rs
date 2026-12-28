mod schedule;

use super::*;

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
