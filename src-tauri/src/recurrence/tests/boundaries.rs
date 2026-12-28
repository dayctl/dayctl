use super::*;

#[test]
fn count_and_until_are_inclusive_boundaries() {
    let start = timed("2025-01-01 09:00", "Europe/Prague");
    for text in ["FREQ=DAILY;COUNT=3", "FREQ=DAILY;UNTIL=20250103T080000Z"] {
        assert_eq!(days(start, text, "2025-01-01", "2025-02-01").len(), 3);
    }
    assert_eq!(
        days(
            start,
            "FREQ=DAILY;UNTIL=20250103T075959Z",
            "2025-01-01",
            "2025-02-01"
        )
        .len(),
        2
    );
    assert_eq!(
        days(
            all_day("2025-01-01", 1),
            "FREQ=DAILY;UNTIL=20250102",
            "2025-01-01",
            "2025-02-01"
        ),
        ["2025-01-01", "2025-01-02"]
    );
}

#[test]
fn rdates_and_exdates_are_deduplicated() {
    let recurrence = Recurrence {
        rule: Some("FREQ=DAILY;COUNT=3".to_owned()),
        rdates: vec![
            local("2025-01-02 09:00"),
            local("2025-01-10 09:00"),
            local("2025-01-10 09:00"),
        ],
        exdates: vec![local("2025-01-03 09:00"), local("2025-01-03 09:00")],
    };
    let found = run(
        timed("2025-01-01 09:00", "UTC"),
        &recurrence,
        "2025-01-01",
        "2025-02-01",
    );
    let positions: Vec<_> = found.iter().map(|item| item.position).collect();
    assert_eq!(
        positions,
        [
            local("2025-01-01 09:00"),
            local("2025-01-02 09:00"),
            local("2025-01-10 09:00")
        ]
    );
}

#[test]
fn old_infinite_series_is_queried_far_in_the_future_with_stable_positions() {
    let schedule = timed("1990-01-01 09:00", "Europe/Prague");
    let first = run(schedule, &rule("FREQ=DAILY"), "2150-03-01", "2150-03-08");
    let second = run(schedule, &rule("FREQ=DAILY"), "2150-03-05", "2150-03-12");
    assert_eq!(first.len(), 7);
    assert_eq!(&first[4..], &second[..3]);

    let viewed_elsewhere = window("2150-03-01", "2150-03-08", chrono_tz::Pacific::Auckland);
    let moved = expand(
        &schedule,
        &rule("FREQ=DAILY"),
        &[],
        &viewed_elsewhere,
        &Limits::default(),
    )
    .unwrap();
    assert!(
        moved
            .iter()
            .all(|item| item.position.time() == local("2150-03-01 09:00").time())
    );
}

#[test]
fn overlapping_and_all_day_multi_day_occurrences_are_included() {
    let overnight = Schedule::Timed {
        start: local("2025-01-01 22:00"),
        zone: Zone::Utc,
        seconds: 3 * 86_400,
    };
    assert_eq!(
        days(overnight, "FREQ=MONTHLY", "2025-02-03", "2025-02-04"),
        ["2025-02-01"]
    );
    assert_eq!(
        days(
            all_day("2025-01-30", 3),
            "FREQ=MONTHLY",
            "2025-02-01",
            "2025-02-02"
        ),
        ["2025-01-30"]
    );
    assert!(
        days(
            all_day("2025-01-30", 2),
            "FREQ=MONTHLY",
            "2025-02-01",
            "2025-02-02"
        )
        .is_empty()
    );
}

#[test]
fn all_day_dates_ignore_offsets() {
    for viewer in [
        chrono_tz::Pacific::Kiritimati,
        chrono_tz::Pacific::Pago_Pago,
    ] {
        let window = Window {
            viewer,
            ..window("2025-03-01", "2025-04-01", viewer)
        };
        let found = expand(
            &all_day("2025-03-29", 1),
            &rule("FREQ=DAILY;COUNT=3"),
            &[],
            &window,
            &Limits::default(),
        )
        .unwrap();
        assert_eq!(found[0].schedule, all_day("2025-03-29", 1));
        assert_eq!(found.len(), 3);
    }
}

#[test]
fn limits_fail_instead_of_truncating_and_cannot_be_loosened() {
    let schedule = timed("1900-01-01 09:00", "UTC");
    let month = window("2025-01-01", "2025-02-01", chrono_tz::UTC);
    let tight = |max_occurrences, max_periods| Limits {
        max_occurrences,
        max_periods,
        ..Default::default()
    };
    for limits in [tight(10, 99_000), tight(5_000, 100)] {
        assert!(matches!(
            expand(&schedule, &rule("FREQ=DAILY"), &[], &month, &limits),
            Err(Error::Limit(_))
        ));
    }
    let unbounded = Limits {
        max_range_days: i64::MAX,
        max_occurrences: u16::MAX,
        max_periods: i64::MAX,
        max_dates: usize::MAX,
    };
    let wide = window("2020-01-01", "2025-01-01", chrono_tz::UTC);
    assert!(matches!(
        expand(&schedule, &rule("FREQ=DAILY"), &[], &wide, &unbounded),
        Err(Error::Limit(_))
    ));
}

#[test]
fn empty_results_are_complete_results() {
    let schedule = timed("2025-01-01 09:00", "UTC");
    assert!(
        run(
            schedule,
            &rule("FREQ=DAILY;COUNT=2"),
            "2025-02-01",
            "2025-03-01"
        )
        .is_empty()
    );
    assert!(run(schedule, &rule("FREQ=DAILY"), "2024-01-01", "2024-02-01").is_empty());
}

#[test]
fn the_period_budget_is_the_exact_boundary() {
    let schedule = all_day("1900-01-01", 1);
    let at = |offset: i64| {
        let first = date("1900-01-01") + chrono::TimeDelta::days(offset);
        let last = first + chrono::TimeDelta::days(5);
        expand(
            &schedule,
            &rule("FREQ=DAILY"),
            &[],
            &window(&first.to_string(), &last.to_string(), chrono_tz::UTC),
            &Limits::default(),
        )
    };
    assert_eq!(at(98_990).unwrap().len(), 5);
    assert!(matches!(at(99_010), Err(Error::Limit(_))));
}
