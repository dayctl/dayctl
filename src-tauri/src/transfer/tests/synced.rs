use super::*;

#[test]
fn a_synced_calendar_needs_confirmation_and_queues_no_guests() {
    let (mut connection, _) = database();
    remote(&connection);
    let refused = planned(&connection, REMOTE, FILE.as_bytes());
    assert!(refused.synced);
    assert_eq!(refused.problems.len(), 2);
    assert!(apply(&mut connection, REMOTE, refused, false, false, Prague).is_err());
    let queued = |connection: &Connection| -> Vec<String> {
        connection
            .prepare("SELECT mutation FROM sync_outbox")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    };
    assert!(queued(&connection).is_empty());

    let plan = planned(&connection, REMOTE, FILE.as_bytes());
    apply(&mut connection, REMOTE, plan, false, true, Prague).unwrap();
    let queued = queued(&connection);
    assert_eq!(queued.len(), 2);
    assert!(
        queued
            .iter()
            .any(|mutation| mutation.contains("RRULE:FREQ=YEARLY"))
    );
    assert!(
        !queued
            .iter()
            .any(|mutation| mutation.contains("guest@example.test"))
    );
    connection
        .execute_batch(
            "UPDATE calendars SET access_level = 'reader' WHERE id =
               '22222222-2222-4222-8222-222222222222';",
        )
        .unwrap();
    assert!(crate::events::portable::is_synced(&connection, REMOTE).is_err());
    connection
        .execute_batch("UPDATE calendars SET access_level = 'owner' WHERE source = 'google';")
        .unwrap();
    let again = planned(&connection, REMOTE, FILE.as_bytes());
    assert!(
        again
            .ready
            .iter()
            .all(|(_, state)| *state == Match::Existing)
    );
}

#[test]
fn a_synced_series_is_exported_as_one_series_with_its_changes() {
    let (mut connection, _) = database();
    remote(&connection);
    let master = r#"{"start":{"dateTime":"2026-10-20T09:00:00+02:00","timeZone":"Europe/Prague"},
        "end":{"dateTime":"2026-10-20T09:30:00+02:00","timeZone":"Europe/Prague"},
        "recurrence":["RRULE:FREQ=WEEKLY"]}"#;
    connection
        .execute(
            "INSERT INTO series_masters VALUES (?1, 'series', ?2)",
            [REMOTE, master],
        )
        .unwrap();
    for (day, start, title) in [
        ("2026-10-20", "2026-10-20T07:00:00.000Z", "Planning"),
        ("2026-10-27", "2026-10-27T08:00:00.000Z", "Planning"),
        ("2026-11-10", "2026-11-10T12:00:00.000Z", "Planning later"),
    ] {
        let id = uuid::Uuid::new_v4().to_string();
        let end = start.replace(":00:00.000Z", ":30:00.000Z");
        connection
            .execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, ?4, ?5, ?4, ?4)",
                [&id, REMOTE, title, start, &end],
            )
            .unwrap();
        let payload = format!(
            r#"{{"iCalUID":"planning@example.test","recurringEventId":"series","originalStartTime":{{"dateTime":"{day}T09:00:00{}","timeZone":"Europe/Prague"}}}}"#,
            if day < "2026-10-25" {
                "+02:00"
            } else {
                "+01:00"
            }
        );
        connection
            .execute(
                "INSERT INTO external_event_links (id, event_id, account_id, calendar_id, provider_event_id, provider_payload)
                 VALUES (?1, ?1, '11111111-1111-4111-8111-111111111111', ?2, ?3, ?4)",
                [&id, REMOTE, day, &payload],
            )
            .unwrap();
    }
    let exported = export(&connection, REMOTE, Format::Ics, Prague).unwrap();
    assert_eq!((exported.count, exported.skipped), (1, 0));
    let text = String::from_utf8(exported.content).unwrap();
    assert!(text.contains("RRULE:FREQ=WEEKLY\r\n"), "{text}");
    assert!(
        text.contains("EXDATE;TZID=Europe/Prague:20261103T090000"),
        "{text}"
    );
    assert!(
        text.contains("RECURRENCE-ID;TZID=Europe/Prague:20261110T090000"),
        "{text}"
    );

    let target = local(&mut connection, "Copy");
    assert_eq!(
        import(&mut connection, &target, text.as_bytes()).imported,
        1
    );
    let copy = series(&connection, &target, "planning@example.test");
    assert_eq!(copy.details.title, "Planning");
    assert_eq!(copy.exceptions.len(), 1);
    let state = planned(&connection, REMOTE, text.as_bytes());
    assert_eq!(state.problems.len(), 1);
}
