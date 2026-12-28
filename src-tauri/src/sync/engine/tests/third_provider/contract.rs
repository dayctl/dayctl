mod limits;

use super::*;

#[test]
fn offline_changes_are_queued_and_sent_with_the_stored_revision() {
    let fixture = fixture(|_| {});
    assert_eq!(fixture.sync().outcome, SyncOutcome::Successful);
    let event = fixture.events().remove(0);
    fixture.retitle(&event, "Edited offline").unwrap();
    fixture
        .database
        .with(|connection| {
            events::create(
                connection,
                EventInput {
                    calendar_id: Some(fixture.calendar.clone()),
                    title: "Created offline".into(),
                    starts_at: "2026-12-12T09:00:00.000Z".into(),
                    ends_at: "2026-12-12T10:00:00.000Z".into(),
                    ..EventInput::default()
                },
            )
        })
        .unwrap();
    assert_eq!(fixture.count("sync_outbox"), 2);

    assert_eq!(fixture.sync().outcome, SyncOutcome::Successful);

    assert_eq!(fixture.count("sync_outbox"), 0);
    assert_eq!(
        fixture.remote.calls("update"),
        ["update fake-event-1 etag-1"]
    );
    assert_eq!(fixture.remote.calls("create"), ["create Created offline"]);
    let titles: Vec<_> = fixture
        .events()
        .into_iter()
        .map(|event| event.content.title)
        .collect();
    assert_eq!(titles, ["Edited offline", "Created offline"]);

    let created = fixture.events().remove(1);
    fixture
        .database
        .with(|connection| events::delete(connection, &created.id))
        .unwrap();
    fixture.sync();
    assert_eq!(fixture.remote.calls("delete").len(), 1);
    assert_eq!(fixture.events().len(), 1);
}

#[test]
fn a_change_on_both_sides_becomes_a_conflict_without_provider_specific_merging() {
    let fixture = fixture(|_| {});
    fixture.sync();
    let stored = fixture.events().remove(0);
    fixture.retitle(&stored, "Mine").unwrap();
    *fixture.remote.provider.events.lock().unwrap() =
        vec![event("fake-event-1", "etag-2", "Theirs")];

    fixture.sync();

    assert_eq!(fixture.count("sync_conflicts"), 1);
    assert_eq!(fixture.events()[0].content.title, "Mine");
    assert_eq!(
        fixture.remote.provider.events.lock().unwrap()[0]
            .event
            .as_ref()
            .unwrap()
            .title,
        "Theirs"
    );
}

#[test]
fn recurring_instances_follow_the_shared_payload_contract() {
    let instance = |day: u32| {
        let start = format!("2026-12-{day}T09:00:00.000Z");
        let mut instance = event(&format!("series-{day}"), "etag-1", "Weekly");
        instance.provider_payload = json!({
            "recurringEventId": "series",
            "originalStartTime": { "dateTime": start },
        })
        .to_string();
        let content = instance.event.as_mut().unwrap();
        content.ends_at = start.replace("T09", "T10");
        content.starts_at = start;
        instance
    };
    let mut master = event("series", "etag-1", "Weekly");
    master.provider_payload = json!({
        "start": { "dateTime": "2026-12-14T09:00:00Z", "timeZone": "UTC" },
        "end": { "dateTime": "2026-12-14T10:00:00Z", "timeZone": "UTC" },
        "recurrence": ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
    })
    .to_string();
    let fixture = fixture(|provider| {
        provider.events = std::sync::Mutex::new(vec![instance(14), instance(21)]);
        provider.masters = std::sync::Mutex::new(vec![master]);
    });
    fixture.sync();

    let events = fixture.events();
    assert_eq!(events.len(), 2);
    assert!(events.iter().all(|event| event.occurrence.is_some()));
    assert_eq!(fixture.count("series_masters"), 1);

    fixture.retitle(&events[1], "Only this one").unwrap();
    fixture.sync();
    assert_eq!(fixture.remote.calls("update"), ["update series-21 etag-1"]);
    let titles: Vec<_> = fixture
        .events()
        .into_iter()
        .map(|event| event.content.title)
        .collect();
    assert_eq!(titles, ["Weekly", "Only this one"]);
}
