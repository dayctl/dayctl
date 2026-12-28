use super::*;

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
