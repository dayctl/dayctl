use super::*;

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
