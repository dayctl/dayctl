use chrono::{DateTime, NaiveDate, NaiveDateTime};
use chrono_tz::Tz;

use super::*;

fn local(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
}

fn date(text: &str) -> NaiveDate {
    text.parse().unwrap()
}

fn zoned(name: &str) -> Zone {
    match name {
        "UTC" => Zone::Utc,
        name => Zone::named(name).unwrap(),
    }
}

fn timed(start: &str, zone: &str) -> Schedule {
    Schedule::Timed {
        start: local(start),
        zone: zoned(zone),
        seconds: 3_600,
    }
}

fn all_day(start: &str, days: u32) -> Schedule {
    Schedule::AllDay {
        start: date(start),
        days,
    }
}

fn window(start: &str, end: &str, viewer: Tz) -> Window {
    let instant = |text: &str| {
        DateTime::parse_from_rfc3339(&format!("{text}T00:00:00Z"))
            .unwrap()
            .to_utc()
    };
    Window {
        start: instant(start),
        end: instant(end),
        viewer,
    }
}

fn rule(text: &str) -> Recurrence {
    Recurrence {
        rule: Some(text.to_owned()),
        ..Default::default()
    }
}

fn run(schedule: Schedule, recurrence: &Recurrence, from: &str, to: &str) -> Vec<Occurrence> {
    let window = window(from, to, chrono_tz::UTC);
    expand(&schedule, recurrence, &[], &window, &Limits::default()).unwrap()
}

fn days(schedule: Schedule, text: &str, from: &str, to: &str) -> Vec<String> {
    run(schedule, &rule(text), from, to)
        .iter()
        .map(|item| item.position.date().to_string())
        .collect()
}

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
fn floating_times_follow_the_viewer() {
    let schedule = Schedule::Timed {
        start: local("2025-01-01 09:00"),
        zone: Zone::Floating,
        seconds: 60,
    };
    assert_eq!(
        schedule
            .bounds(chrono_tz::Europe::Prague)
            .0
            .format("%H:%M")
            .to_string(),
        "08:00"
    );
}

#[test]
fn daily_weekly_monthly_and_yearly_rules() {
    let start = || timed("2025-01-31 09:00", "UTC");
    assert_eq!(
        days(start(), "FREQ=DAILY;INTERVAL=3", "2025-02-01", "2025-02-10"),
        ["2025-02-03", "2025-02-06", "2025-02-09"]
    );
    assert_eq!(
        days(
            start(),
            "FREQ=WEEKLY;BYDAY=MO,WE,FR",
            "2025-02-01",
            "2025-02-08"
        ),
        ["2025-02-03", "2025-02-05", "2025-02-07"]
    );
    assert_eq!(
        days(start(), "FREQ=MONTHLY", "2025-01-01", "2025-08-01"),
        ["2025-01-31", "2025-03-31", "2025-05-31", "2025-07-31"]
    );
    assert_eq!(
        days(
            timed("2025-02-03 09:00", "UTC"),
            "FREQ=MONTHLY;BYDAY=1MO",
            "2025-02-01",
            "2025-04-01"
        ),
        ["2025-02-03", "2025-03-03"]
    );
    assert_eq!(
        days(
            start(),
            "FREQ=MONTHLY;BYDAY=-1FR",
            "2025-02-01",
            "2025-04-01"
        ),
        ["2025-02-28", "2025-03-28"]
    );
    assert_eq!(
        days(
            all_day("2024-02-29", 1),
            "FREQ=YEARLY",
            "2027-01-01",
            "2028-12-01"
        ),
        ["2028-02-29"]
    );
}

#[test]
fn rfc_5545_examples() {
    for (start, text, expected) in [
        (
            "1997-05-12",
            "FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO;COUNT=3",
            &["1997-05-12", "1998-05-11", "1999-05-17"][..],
        ),
        (
            "1997-05-19",
            "FREQ=YEARLY;BYDAY=20MO;COUNT=3",
            &["1997-05-19", "1998-05-18", "1999-05-17"],
        ),
        (
            "1997-09-04",
            "FREQ=MONTHLY;COUNT=3;BYDAY=TU,WE,TH;BYSETPOS=3",
            &["1997-09-04", "1997-10-07", "1997-11-06"],
        ),
        (
            "1997-09-29",
            "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2;COUNT=3",
            &["1997-09-29", "1997-10-30", "1997-11-27"],
        ),
        (
            "1997-08-05",
            "FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO",
            &["1997-08-05", "1997-08-10", "1997-08-19", "1997-08-24"],
        ),
        (
            "1997-08-05",
            "FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU",
            &["1997-08-05", "1997-08-17", "1997-08-19", "1997-08-31"],
        ),
        (
            "2007-01-15",
            "FREQ=MONTHLY;BYMONTHDAY=15,30;COUNT=5",
            &[
                "2007-01-15",
                "2007-01-30",
                "2007-02-15",
                "2007-03-15",
                "2007-03-30",
            ],
        ),
        (
            "1996-11-05",
            "FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8;COUNT=3",
            &["1996-11-05", "2000-11-07", "2004-11-02"],
        ),
    ] {
        let schedule = all_day(start, 1);
        let year: i32 = start[..4].parse().unwrap();
        let mut found = Vec::new();
        for offset in 0..10 {
            found.extend(days(
                schedule,
                text,
                &format!("{}-01-01", year + offset),
                &format!("{}-01-01", year + offset + 1),
            ));
        }
        found.dedup();
        assert_eq!(found, expected, "{text}");
    }
}

fn instants(schedule: Schedule, recurrence: &Recurrence) -> Vec<String> {
    run(schedule, recurrence, "2025-01-01", "2026-01-01")
        .iter()
        .map(|item| {
            item.schedule
                .bounds(chrono_tz::UTC)
                .0
                .format("%m-%d %H:%M")
                .to_string()
        })
        .collect()
}

#[test]
fn generated_nonexistent_times_are_skipped_and_not_counted() {
    for (zone, start, expected) in [
        (
            "Europe/Prague",
            "2025-03-29 02:30",
            ["03-29 01:30", "03-31 00:30", "04-01 00:30"],
        ),
        (
            "America/Los_Angeles",
            "2025-03-08 02:30",
            ["03-08 10:30", "03-10 09:30", "03-11 09:30"],
        ),
        (
            "Australia/Lord_Howe",
            "2025-10-04 02:15",
            ["10-03 15:45", "10-05 15:15", "10-06 15:15"],
        ),
        (
            "UTC",
            "2025-03-29 02:30",
            ["03-29 02:30", "03-30 02:30", "03-31 02:30"],
        ),
    ] {
        let found = instants(timed(start, zone), &rule("FREQ=DAILY;COUNT=3"));
        assert_eq!(found, expected, "{zone}");
    }
}

#[test]
fn ambiguous_times_use_the_first_instant() {
    for (zone, start, expected) in [
        (
            "Europe/Prague",
            "2025-10-25 02:30",
            ["10-25 00:30", "10-26 00:30", "10-27 01:30"],
        ),
        (
            "America/Los_Angeles",
            "2025-11-01 01:30",
            ["11-01 08:30", "11-02 08:30", "11-03 09:30"],
        ),
        (
            "Australia/Lord_Howe",
            "2025-04-05 01:45",
            ["04-04 14:45", "04-05 14:45", "04-06 15:15"],
        ),
        (
            "UTC",
            "2025-10-25 02:30",
            ["10-25 02:30", "10-26 02:30", "10-27 02:30"],
        ),
    ] {
        let found = instants(timed(start, zone), &rule("FREQ=DAILY;COUNT=3"));
        assert_eq!(found, expected, "{zone}");
    }
}

#[test]
fn transitions_with_until_exclusions_and_modifications() {
    let schedule = timed("2025-03-29 02:30", "Europe/Prague");
    assert_eq!(
        instants(schedule, &rule("FREQ=DAILY;UNTIL=20250331T003000Z")),
        ["03-29 01:30", "03-31 00:30"]
    );
    let excluded = Recurrence {
        exdates: vec![local("2025-03-31 02:30")],
        ..rule("FREQ=DAILY;COUNT=3")
    };
    assert_eq!(
        instants(schedule, &excluded),
        ["03-29 01:30", "04-01 00:30"]
    );

    let window = window("2025-03-01", "2025-05-01", chrono_tz::UTC);
    let change = |position: &str, replacement: Option<&str>| Exception {
        position: local(position),
        replacement: replacement.map(|start| timed(start, "Europe/Prague")),
    };
    let apply = |exception| {
        expand(
            &schedule,
            &rule("FREQ=DAILY;COUNT=3"),
            &[exception],
            &window,
            &Limits::default(),
        )
    };
    let moved = apply(change("2025-03-31 02:30", Some("2025-03-30 02:30"))).unwrap();
    assert_eq!(moved[1].position, local("2025-03-31 02:30"));
    assert_eq!(
        moved[1]
            .schedule
            .bounds(chrono_tz::UTC)
            .0
            .format("%H:%M")
            .to_string(),
        "01:30"
    );
    assert!(matches!(
        apply(change("2025-03-30 02:30", None)),
        Err(Error::Invalid(_))
    ));
}

#[test]
fn explicit_values_in_a_gap_move_forward_without_duplicates() {
    let start = timed("2025-03-30 02:30", "Europe/Prague");
    assert_eq!(
        instants(start, &rule("FREQ=DAILY;COUNT=2")),
        ["03-30 01:30", "03-31 00:30"]
    );
    let additions = Recurrence {
        rdates: vec![local("2025-03-30 02:30"), local("2025-03-30 03:30")],
        ..Default::default()
    };
    assert_eq!(
        instants(timed("2025-03-01 12:00", "Europe/Prague"), &additions),
        ["03-01 11:00", "03-30 01:30"]
    );
}

#[test]
fn floating_candidates_do_not_depend_on_the_viewer() {
    let schedule = Schedule::Timed {
        start: local("2025-03-29 02:30"),
        zone: Zone::Floating,
        seconds: 60,
    };
    for viewer in [chrono_tz::Europe::Prague, chrono_tz::UTC] {
        let found = expand(
            &schedule,
            &rule("FREQ=DAILY;COUNT=3"),
            &[],
            &window("2025-03-01", "2025-05-01", viewer),
            &Limits::default(),
        )
        .unwrap();
        let positions: Vec<_> = found.iter().map(|item| item.position).collect();
        assert_eq!(positions[1], local("2025-03-30 02:30"));
        assert_eq!(positions.len(), 3);
    }
}

#[test]
fn local_time_survives_offset_transitions() {
    for (zone, start, expected) in [
        (
            "Europe/Prague",
            "2025-03-29 09:00",
            ["03-29 08:00", "03-30 07:00"],
        ),
        (
            "America/Los_Angeles",
            "2025-11-01 09:00",
            ["11-01 16:00", "11-02 17:00"],
        ),
        (
            "Asia/Kathmandu",
            "2025-03-29 09:00",
            ["03-29 03:15", "03-30 03:15"],
        ),
    ] {
        let found = instants(timed(start, zone), &rule("FREQ=DAILY;COUNT=2"));
        assert_eq!(found, expected, "{zone}");
    }
}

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

#[test]
fn sparse_rules_match_an_independent_calendar_walk_up_to_the_budget() {
    use chrono::{Datelike, Weekday};

    let start = date("1904-02-29");
    let schedule = all_day("1904-02-29", 1);
    let text = "FREQ=DAILY;BYMONTH=2;BYMONTHDAY=29;BYDAY=MO";
    let expected: Vec<_> = start
        .iter_days()
        .take(99_000)
        .filter(|day| day.month() == 2 && day.day() == 29 && day.weekday() == Weekday::Mon)
        .collect();
    assert!(expected.len() > 5);
    for day in expected {
        let found = days(
            schedule,
            text,
            &format!("{}-01-01", day.year()),
            &format!("{}-01-01", day.year() + 1),
        );
        assert_eq!(found, [day.to_string()]);
    }
    assert!(days(schedule, text, "2150-01-01", "2151-01-01").is_empty());
}

#[test]
fn sparse_yearly_rules_reach_distant_windows() {
    assert_eq!(
        days(
            all_day("2020-12-31", 1),
            "FREQ=YEARLY;BYYEARDAY=366",
            "2196-01-01",
            "2197-01-01"
        ),
        ["2196-12-31"]
    );
    assert_eq!(
        days(
            all_day("2020-12-28", 1),
            "FREQ=YEARLY;BYWEEKNO=53;BYDAY=MO",
            "2048-01-01",
            "2049-01-01"
        ),
        ["2048-12-28"]
    );
    assert!(
        days(
            all_day("1900-01-01", 1),
            "FREQ=YEARLY;INTERVAL=1000",
            "2150-01-01",
            "2151-01-01"
        )
        .is_empty()
    );
}
