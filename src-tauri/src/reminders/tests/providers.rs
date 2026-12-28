use super::*;

const GOOGLE: &str = "
    INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
    VALUES ('22222222-2222-4222-8222-222222222222', 'google', 'subject', 'a@example.com', 'connected', 'now', 'now');
    INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
        access_level, created_at, updated_at)
    VALUES ('remote', '22222222-2222-4222-8222-222222222222', 'remote', 'google', 'Remote',
        '#446688', 'owner', 'now', 'now');
    INSERT INTO calendar_default_reminders
    VALUES ('remote', '[{\"method\":\"popup\",\"minutes\":15}]');
    INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
    VALUES ('11111111-1111-4111-8111-111111111111', 'remote', 'Remote', 0,
        '2026-12-28T09:00:00.000Z', '2026-12-28T10:00:00.000Z', 'now', 'now');
    INSERT INTO external_event_links
        (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
    VALUES ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'remote', 'master_1', 'etag',
        '{\"recurringEventId\":\"master\",\"originalStartTime\":{\"dateTime\":\"2026-12-28T09:00:00Z\"},\"reminders\":{\"useDefault\":true}}');
";

#[test]
fn reads_provider_reminders_and_overrides_them_only_locally() {
    let mut fixture = Fixture::new(UTC);
    fixture.execute(GOOGLE);
    let id = "11111111-1111-4111-8111-111111111111";
    let now = "2026-12-28T00:00:00Z";
    let start = START.to_owned();
    assert_eq!(fixture.found(now), [(start.clone(), vec![15], true)]);

    fixture.settings.synced = false;
    fixture.run(now);
    assert_eq!(fixture.presented(), []);

    let set = |scope: &str, minutes: i32| {
        let request = json!({
            "seriesId": id, "originalStart": "20261228T090000", "expectedRevision": "etag",
            "scope": scope, "timeZone": "UTC",
            "event": { "title": "Remote", "allDay": false, "startsAt": START, "endsAt": END },
        });
        fixture.database.with(|connection| {
            edits::update_series(
                connection,
                &serde_json::from_value(request).unwrap(),
                Some(vec![minutes]),
                true,
            )
        })
    };
    set("occurrence", 5).unwrap();
    assert_eq!(fixture.found(now), [(start.clone(), vec![5], false)]);
    set("series", 20).unwrap();
    assert_eq!(fixture.found(now), [(start, vec![20], false)]);
    assert!(set("following", 1).is_err());

    fixture
        .database
        .with(|connection| {
            let queued: i64 =
                connection.query_row("SELECT COUNT(*) FROM sync_outbox", [], |row| row.get(0))?;
            assert_eq!(queued, 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn removing_a_calendar_removes_its_reminders_and_history() {
    let fixture = Fixture::new(UTC);
    fixture.execute(GOOGLE);
    fixture.run("2026-12-28T08:40:00Z");
    fixture.run("2026-12-28T08:45:00Z");
    assert_eq!(fixture.deliveries("2026-12-28T08:45:00Z").history.len(), 1);
    fixture.execute("INSERT INTO event_reminders VALUES ('remote/master', '[5]')");

    fixture.execute(
        "DELETE FROM events WHERE calendar_id = 'remote'; DELETE FROM calendars WHERE id = 'remote'",
    );

    assert_eq!(
        fixture.deliveries("2026-12-28T08:45:00Z"),
        Deliveries::default()
    );
    fixture.execute(
        "CREATE TABLE empty_check (n INTEGER CHECK (n = 0)) STRICT;
        INSERT INTO empty_check SELECT COUNT(*) FROM event_reminders;
        DROP TABLE empty_check;",
    );
    fixture.run("2026-12-28T08:46:00Z");
}

#[test]
fn an_unreadable_database_is_reported_instead_of_crashing() {
    let fixture = Fixture::new(UTC);
    fixture.execute("DROP TABLE reminder_state");
    let now = at("2026-12-28T00:00:00Z");
    let found = agenda(&fixture.database, now, UTC).unwrap();

    assert!(
        reconcile(
            &fixture.database,
            &fixture.notifier,
            &fixture.settings,
            &found,
            &Context {
                now,
                viewer: UTC,
                started_at: now,
                register_again: false,
            }
        )
        .is_err()
    );
}

#[test]
fn rejects_reminders_outside_the_supported_range() {
    assert_eq!(store::checked(vec![30, 5, 30]).unwrap(), [5, 30]);
    assert!(store::checked(vec![28 * 24 * 60 + 1]).is_err());
    assert!(store::checked((0..9).collect()).is_err());
    assert_eq!(TimeDelta::minutes(28 * 24 * 60), store::LONGEST_LEAD);
}
