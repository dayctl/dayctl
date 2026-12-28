use super::*;

#[test]
fn schedule_changes_cannot_orphan_exceptions() {
    let mut connection = database();
    let schedule = timed("2025-01-01 09:00", "UTC");
    let saved = series::create(&mut connection, LOCAL, daily(schedule)).unwrap();
    let cancelled = |position| SeriesException {
        position,
        replacement: None,
    };
    assert!(
        series::put_exception(
            &mut connection,
            LOCAL,
            &saved.id,
            cancelled(local("2025-01-09 09:00"))
        )
        .is_err()
    );
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        cancelled(local("2025-01-02 09:00")),
    )
    .unwrap();
    for changed in [
        timed("2025-01-01 10:00", "UTC"),
        timed("2025-01-01 09:00", "Europe/Prague"),
    ] {
        assert!(series::update(&mut connection, LOCAL, &saved.id, daily(changed)).is_err());
    }
    let mut renamed = daily(schedule);
    renamed.details = details("Renamed");
    let updated = series::update(&mut connection, LOCAL, &saved.id, renamed).unwrap();
    assert_eq!(updated.details.title, "Renamed");
    assert_eq!(updated.exceptions.len(), 1);
}

#[test]
fn floating_series_and_overrides_follow_the_viewer() {
    let mut connection = database();
    let saved =
        series::create(&mut connection, LOCAL, daily(floating("2025-01-01 09:00"))).unwrap();
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-02 09:00"),
            replacement: Some(Override {
                details: details("Later"),
                schedule: floating("2025-01-02 11:00"),
            }),
        },
    )
    .unwrap();
    for (viewer, expected) in [
        (chrono_tz::UTC, "2025-01-02T11:00:00.000Z"),
        (chrono_tz::Europe::Prague, "2025-01-02T10:00:00.000Z"),
        (chrono_tz::America::Los_Angeles, "2025-01-02T19:00:00.000Z"),
    ] {
        let window = Window {
            viewer,
            ..window("2025-01-01", "2025-01-04")
        };
        let result = range::list(&connection, &window, &Limits::default()).unwrap();
        let moved = &result.items[1];
        assert_eq!(moved.event.content.starts_at, expected);
        assert_eq!(
            moved.occurrence.as_ref().unwrap().id,
            format!("{}/20250102T090000", saved.id)
        );
    }
}

#[test]
fn exceptions_stay_unique_stable_and_leave_with_their_series() {
    let mut connection = database();
    let plain = events::create(
        &mut connection,
        single("2025-01-04T08:00:00Z", "2025-01-04T09:00:00Z"),
    )
    .unwrap();
    let saved = series::create(
        &mut connection,
        LOCAL,
        daily(timed("2025-01-01 09:00", "UTC")),
    )
    .unwrap();
    let position = local("2025-01-02 09:00");
    let moved = SeriesException {
        position,
        replacement: Some(Override {
            details: details("Moved"),
            schedule: timed("2025-02-02 15:00", "America/Los_Angeles"),
        }),
    };
    series::put_exception(&mut connection, LOCAL, &saved.id, moved.clone()).unwrap();
    series::put_exception(&mut connection, LOCAL, &saved.id, moved.clone()).unwrap();
    series::put_exception(
        &mut connection,
        LOCAL,
        &saved.id,
        SeriesException {
            position: local("2025-01-03 09:00"),
            replacement: None,
        },
    )
    .unwrap();
    assert_eq!(count(&connection, "event_exceptions"), 2);
    assert_eq!(
        series::read(&connection, LOCAL, &saved.id)
            .unwrap()
            .exceptions[0],
        moved
    );

    let january = range_of(&connection, "2025-01-01", "2025-01-10");
    let titles: Vec<_> = january
        .items
        .iter()
        .map(|item| item.event.content.starts_at[..10].to_owned())
        .collect();
    assert_eq!(
        titles,
        ["2025-01-01", "2025-01-04", "2025-01-04", "2025-01-05"]
    );
    let overlapping = range_of(&connection, "2025-01-04", "2025-02-01");
    assert_eq!(january.items[1..], overlapping.items[..]);

    let february = range_of(&connection, "2025-02-01", "2025-02-10");
    assert_eq!(february.items.len(), 1);
    assert_eq!(
        february.items[0].occurrence.as_ref().unwrap().id,
        format!("{}/20250102T090000", saved.id)
    );
    assert_eq!(february.items[0].event.content.title, "Moved");
    assert_eq!(
        february.items[0].event.content.starts_at,
        "2025-02-02T23:00:00.000Z"
    );
    assert!(
        range_of(&connection, "2025-02-03", "2025-02-10")
            .items
            .is_empty()
    );

    series::delete_exception(&mut connection, LOCAL, &saved.id, position).unwrap();
    assert!(series::delete_exception(&mut connection, LOCAL, &saved.id, position).is_err());
    series::delete(&mut connection, LOCAL, &saved.id).unwrap();
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
    assert_eq!(events::list(&mut connection).unwrap()[0].id, plain.id);
}
