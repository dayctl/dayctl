use super::*;

#[test]
fn series_store_their_time_kind_without_creating_events() {
    let mut connection = database();
    for (schedule, kind, zone, starts) in [
        (
            timed("2025-03-29 09:00", "Europe/Prague"),
            "zoned",
            Some("Europe/Prague"),
            "2025-03-29T09:00:00",
        ),
        (
            timed("2025-03-29 09:00", "UTC"),
            "utc",
            None,
            "2025-03-29T09:00:00Z",
        ),
        (
            floating("2025-03-29 09:00"),
            "floating",
            None,
            "2025-03-29T09:00:00",
        ),
        (
            Schedule::AllDay {
                start: local("2025-03-29 00:00").date(),
                days: 2,
            },
            "date",
            None,
            "2025-03-29",
        ),
    ] {
        let saved = series::create(&mut connection, LOCAL, daily(schedule)).unwrap();
        let stored: (String, Option<String>, String) = connection
            .query_row(
                "SELECT time_kind, time_zone, starts FROM event_series WHERE id = ?1",
                [&saved.id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            stored,
            (kind.to_owned(), zone.map(str::to_owned), starts.to_owned())
        );
        let read = series::read(&connection, LOCAL, &saved.id).unwrap();
        assert_eq!(read.schedule, schedule);
        assert_eq!(read.recurrence, saved.recurrence);
    }
    assert_eq!(count(&connection, "events"), 0);
    assert!(
        connection
            .execute(
                "UPDATE event_series SET time_kind = 'floating' WHERE time_kind = 'utc'",
                []
            )
            .is_err()
    );
    assert!(
        connection
            .execute(
                "UPDATE event_series SET time_zone = NULL WHERE time_kind = 'zoned'",
                []
            )
            .is_err()
    );
}

#[test]
fn invalid_input_is_rejected_without_writes() {
    let mut connection = database();
    let utc = timed("2025-01-01 09:00", "UTC");
    let mut empty = daily(utc);
    empty.recurrence.rule = None;
    let mut untitled = daily(utc);
    untitled.details.title = " ".to_owned();
    let mut unsynchronized = daily(utc);
    unsynchronized.recurrence.rule = Some("FREQ=MONTHLY;BYDAY=2MO".to_owned());
    let zero = daily(Schedule::Timed {
        start: local("2025-01-01 09:00"),
        zone: Zone::Utc,
        seconds: 0,
    });
    for input in [empty, untitled, unsynchronized, zero] {
        assert!(series::create(&mut connection, LOCAL, input).is_err());
    }
    assert_eq!(count(&connection, "event_series"), 0);

    let saved = series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    let change = |schedule, title: &str| SeriesException {
        position: local("2025-01-02 09:00"),
        replacement: Some(Override {
            details: details(title),
            schedule,
        }),
    };
    let nothing = Schedule::AllDay {
        start: local("2025-01-02 00:00").date(),
        days: 0,
    };
    for exception in [change(nothing, "Title"), change(utc, "")] {
        assert!(series::put_exception(&mut connection, LOCAL, &saved.id, exception).is_err());
    }
    assert!(series::read(&connection, LOCAL, "not-an-id").is_err());
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn writes_stay_inside_their_local_calendar() {
    let mut connection = database();
    let new_calendar = |connection: &mut Connection| {
        calendars::create_local(
            connection,
            NewLocalCalendar {
                name: "Other".to_owned(),
                color: "#112233".to_owned(),
            },
        )
        .unwrap()
    };
    let other = new_calendar(&mut connection);
    let account = "12345678-1234-1234-1234-123456789012";
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'subject', 'a@example.test', 'connected', 'c', 'u')",
            [account],
        )
        .unwrap();
    calendars::sync_external(
        &mut connection,
        account,
        vec![ExternalCalendar {
            rename_scope: None,
            provider_calendar_id: "remote".to_owned(),
            name: "Remote".to_owned(),
            access_level: AccessLevel::Owner,
            color: None,
        }],
    )
    .unwrap();
    let remote: String = connection
        .query_row(
            "SELECT id FROM calendars WHERE source = 'google'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let input = daily(timed("2025-01-01 09:00", "UTC"));
    assert!(series::create(&mut connection, &remote, input.clone()).is_err());
    let saved = series::create(&mut connection, LOCAL, input.clone()).unwrap();

    assert!(matches!(
        series::read(&connection, &other.id, &saved.id),
        Err(Error::NotFound)
    ));
    assert!(series::update(&mut connection, &other.id, &saved.id, input).is_err());
    assert!(series::delete(&mut connection, &other.id, &saved.id).is_err());
    assert!(matches!(
        events::delete(&mut connection, &saved.id),
        Err(Error::NotFound)
    ));
    assert_eq!(count(&connection, "sync_outbox"), 0);

    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-02 09:00"),
            replacement: None,
        },
    )
    .unwrap();
    calendars::delete_local(&mut connection, LOCAL).unwrap();
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}
