use super::*;

#[test]
fn registers_an_alert_ahead_and_records_it_once() {
    let mut fixture = Fixture::new(Prague);
    fixture.create(START, END, &[10, 10, 60]);

    assert_eq!(
        fixture.run("2026-12-28T07:30:00Z"),
        at("2026-12-28T08:00:00Z")
    );
    let registered = fixture.presented();
    assert_eq!(registered.len(), 2);
    let first = registered.iter().min_by_key(|alert| alert.at).unwrap();
    assert_eq!(first.at, Some(at("2026-12-28T08:00:00Z")));
    assert_eq!(first.title, "Review");
    assert_eq!(first.body, "Today at 10:00\nRoom 2");

    fixture.run("2026-12-28T08:00:00Z");
    fixture.run("2026-12-28T08:00:01Z");
    fixture.restart("2026-12-28T08:01:00Z");
    fixture.run("2026-12-28T08:01:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(fixture.withdrawn(), 0);
    let listed = fixture.deliveries("2026-12-28T08:01:00Z");
    assert_eq!((listed.active.len(), listed.history.len()), (0, 1));
}

#[test]
fn an_alert_shown_while_the_app_was_closed_is_not_repeated() {
    let mut fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T07:30:00Z");
    fixture.restart("2026-12-28T09:30:00Z");
    fixture.notifier.in_front.store(true, Relaxed);

    fixture.run("2026-12-28T09:30:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(fixture.deliveries("2026-12-28T09:30:00Z").active, []);
    assert_eq!(fixture.deliveries("2026-12-28T09:30:00Z").history.len(), 1);
}

#[test]
fn does_not_look_at_reminders_from_before_the_first_run() {
    let fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);

    fixture.run("2026-12-28T08:55:00Z");

    assert_eq!(fixture.presented(), []);
    assert_eq!(
        fixture.deliveries("2026-12-28T08:55:00Z"),
        Deliveries::default()
    );
}

#[test]
fn overdue_alerts_follow_the_missed_setting() {
    for (notify, now, presented, missed) in [
        (true, "2026-12-28T09:20:00Z", 1, false),
        (true, "2026-12-28T10:20:00Z", 0, true),
        (false, "2026-12-28T09:20:00Z", 0, true),
    ] {
        let mut fixture = Fixture::new(UTC);
        fixture.settings.notify_missed = notify;
        fixture.run("2026-12-28T07:30:00Z");
        fixture.create(START, END, &[10]);

        fixture.run(now);

        assert_eq!(fixture.presented().len(), presented, "{now}");
        assert_eq!(fixture.deliveries(now).history[0].missed, missed, "{now}");
    }
}

#[test]
fn moving_or_deleting_an_event_replaces_its_alerts() {
    let fixture = Fixture::new(UTC);
    let event = fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T07:30:00Z");
    fixture.presented();
    let moved = json!({
        "title": "Review", "startsAt": "2026-12-28T12:00:00.000Z",
        "endsAt": "2026-12-28T13:00:00.000Z",
    });
    fixture
        .database
        .with(|connection| {
            edits::update(
                connection,
                &event.id,
                serde_json::from_value(moved).unwrap(),
                None,
                false,
            )
        })
        .unwrap();

    fixture.run("2026-12-28T07:31:00Z");

    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T11:50:00Z")));

    fixture.execute(&format!("DELETE FROM events WHERE id = '{}'", event.id));
    fixture.run("2026-12-28T11:50:00Z");
    assert_eq!(fixture.withdrawn(), 1);
    assert_eq!(fixture.presented(), []);
    fixture
        .database
        .with(|connection| {
            let left: i64 =
                connection
                    .query_row("SELECT COUNT(*) FROM event_reminders", [], |row| row.get(0))?;
            assert_eq!(left, 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn a_snoozed_alert_returns_until_the_event_moves() {
    let fixture = Fixture::new(UTC);
    let event = fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.run("2026-12-28T08:50:00Z");
    let id = format!("{}@{START}#10", event.id);
    let snooze = |until: &str| {
        fixture
            .database
            .with(|connection| deliveries::snooze(connection, &id, at(until)))
            .unwrap();
    };
    fixture.presented();

    snooze("2026-12-28T09:00:00Z");
    assert_eq!(
        fixture.run("2026-12-28T08:51:00Z"),
        at("2026-12-28T09:00:00Z")
    );
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T09:00:00Z")));
    fixture.run("2026-12-28T09:00:00Z");
    fixture.run("2026-12-28T09:00:30Z");
    assert_eq!(fixture.presented(), []);
    assert!(fixture.deliveries("2026-12-28T09:00:30Z").history[0].unread);

    snooze("2026-12-28T09:10:00Z");
    fixture.execute("UPDATE events SET starts_at = '2026-12-28T09:30:00.000Z'");
    fixture.run("2026-12-28T09:10:00Z");
    assert_eq!(fixture.presented()[0].at, Some(at("2026-12-28T09:20:00Z")));
    assert!(matches!(
        fixture.database.with(|connection| deliveries::snooze(
            connection,
            "gone",
            at("2026-12-28T09:10:00Z")
        )),
        Err(Error::NotFound)
    ));
}

#[test]
fn an_alert_opens_its_event_without_a_stored_delivery() {
    let target = Target::of("series/20261229T090000@2026-12-29T09:00:00.000Z#10").unwrap();

    assert_eq!(target.event_id, "series/20261229T090000");
    assert_eq!(target.starts_at, "2026-12-29T09:00:00.000Z");
    assert!(!target.all_day);
    assert!(Target::of("event@2026-12-29#-540").unwrap().all_day);
    assert_eq!(Target::of("test"), None);
}

#[test]
fn an_alert_due_within_seconds_is_shown_instead_of_registered() {
    let fixture = Fixture::new(UTC);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.create(START, END, &[10]);

    fixture.run("2026-12-28T08:49:59Z");
    assert_eq!(fixture.presented(), []);
    fixture.run("2026-12-28T08:50:00Z");

    assert_eq!(fixture.presented()[0].at, None);
}

#[test]
fn turning_the_clock_back_does_not_repeat_alerts() {
    let fixture = Fixture::new(UTC);
    fixture.create(START, END, &[10]);
    fixture.run("2026-12-28T08:49:00Z");
    fixture.run("2026-12-28T08:50:00Z");
    fixture.presented();

    fixture.run("2026-12-28T08:00:00Z");
    fixture.run("2026-12-28T08:50:00Z");

    assert_eq!(fixture.presented(), []);
}
