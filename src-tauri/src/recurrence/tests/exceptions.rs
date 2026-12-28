use super::*;

#[test]
fn exceptions_follow_their_effective_time() {
    let schedule = timed("2025-01-01 09:00", "UTC");
    let moved = |position: &str, to: &str| Exception {
        position: local(position),
        replacement: Some(timed(to, "UTC")),
    };
    let exceptions = [
        moved("2025-01-02 09:00", "2025-03-01 09:00"),
        moved("2025-06-01 09:00", "2025-01-03 12:00"),
        Exception {
            position: local("2025-01-04 09:00"),
            replacement: None,
        },
    ];
    let window = window("2025-01-01", "2025-01-06", chrono_tz::UTC);
    let found = expand(
        &schedule,
        &rule("FREQ=DAILY"),
        &exceptions,
        &window,
        &Limits::default(),
    )
    .unwrap();
    let positions: Vec<_> = found.iter().map(|item| item.position.to_string()).collect();
    assert_eq!(
        positions,
        [
            "2025-01-01 09:00:00",
            "2025-01-03 09:00:00",
            "2025-06-01 09:00:00",
            "2025-01-05 09:00:00"
        ]
    );
    assert!(found[2].modified);
}

#[test]
fn invalid_exceptions_are_rejected_by_expansion() {
    let schedule = timed("2025-01-01 09:00", "UTC");
    let recurrence = Recurrence {
        exdates: vec![local("2025-01-03 09:00")],
        ..rule("FREQ=DAILY;COUNT=5")
    };
    let window = window("2025-01-01", "2025-02-01", chrono_tz::UTC);
    let cancel = |position: &str| Exception {
        position: local(position),
        replacement: None,
    };
    let empty = Exception {
        position: local("2025-01-02 09:00"),
        replacement: Some(all_day("2025-01-02", 0)),
    };
    for exceptions in [
        vec![cancel("2025-01-02 09:00"), cancel("2025-01-02 09:00")],
        vec![cancel("2025-01-02 10:00")],
        vec![cancel("2025-01-03 09:00")],
        vec![cancel("2025-01-09 09:00")],
        vec![cancel("2024-12-31 09:00")],
        vec![empty],
    ] {
        let result = expand(
            &schedule,
            &recurrence,
            &exceptions,
            &window,
            &Limits::default(),
        );
        assert!(matches!(result, Err(Error::Invalid(_))), "{exceptions:?}");
    }
}

#[test]
fn invalid_definitions_are_rejected() {
    let schedule = timed("2025-01-01 09:00", "UTC");
    for text in [
        "",
        "FREQ=NEVER",
        "FREQ=DAILY;",
        "FREQ=DAILY;X=1",
        "FREQ=DAILY;FREQ=DAILY",
        "FREQ=DAILY\nRRULE:FREQ=DAILY",
        "FREQ=DAILY;INTERVAL=0",
        "FREQ=DAILY;INTERVAL=1001",
        "FREQ=DAILY;COUNT=0",
        "FREQ=DAILY;COUNT=2;UNTIL=20260101T000000Z",
        "FREQ=DAILY;UNTIL=20260101",
        "FREQ=DAILY;UNTIL=20200101T000000Z",
        "FREQ=WEEKLY;BYDAY=1MO",
        "FREQ=MONTHLY;BYDAY=60MO",
        "FREQ=MONTHLY;BYMONTHDAY=0",
        "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30",
        "FREQ=DAILY;BYEASTER=1",
        "FREQ=é",
        "FREQ=MONTHLY;BYDAY=1MO",
        "FREQ=DAILY;BYDAY=MO;BYSETPOS=2",
    ] {
        assert!(validate(&schedule, &rule(text)).is_err(), "{text:?}");
    }
    assert!(validate(&schedule, &rule(&"A".repeat(10_000))).is_err());
    assert!(validate(&schedule, &Recurrence::default()).is_err());
    assert_eq!(
        validate(&schedule, &rule("rrule:freq=daily")).unwrap(),
        rule("FREQ=DAILY")
    );
    let not_a_date = Recurrence {
        rdates: vec![local("2025-01-02 09:00")],
        ..Default::default()
    };
    assert!(validate(&all_day("2025-01-01", 1), &not_a_date).is_err());
    assert!(Zone::named("Mars/Olympus").is_err());
}

#[test]
fn unsupported_rules_are_preserved_but_never_approximated() {
    let schedule = timed("2025-01-07 09:00", "UTC");
    let window = window("2025-01-01", "2025-02-01", chrono_tz::UTC);
    for text in [
        "FREQ=HOURLY",
        "FREQ=DAILY;BYHOUR=9,17",
        "FREQ=WEEKLY;BYDAY=MO,TU,WE;BYSETPOS=1",
        "FREQ=YEARLY;BYWEEKNO=2",
    ] {
        assert_eq!(validate(&schedule, &rule(text)).unwrap(), rule(text));
        assert!(matches!(
            expand(&schedule, &rule(text), &[], &window, &Limits::default()),
            Err(Error::Unsupported(_))
        ));
    }
}
