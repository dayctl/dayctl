use super::*;

#[test]
fn requests_reject_invalid_dates_zones_and_sizes() {
    let limits = Limits::default();
    for (start, end, zone) in [
        ("2025-01-02", "2025-01-02", "UTC"),
        ("2025-01-03", "2025-01-02", "UTC"),
        ("2025-1-02", "2025-01-03", "UTC"),
        ("2025-02-30", "2025-03-03", "UTC"),
        ("2025-01-01T00:00", "2025-01-03", "UTC"),
        ("", "2025-01-03", "UTC"),
        ("1800-01-01", "1800-01-05", "UTC"),
        ("2025-01-01", "2027-02-01", "UTC"),
        ("2025-01-01", "2025-01-05", ""),
        ("2025-01-01", "2025-01-05", "Mars/Olympus"),
        ("2025-01-01", "2025-01-05", "Floating"),
        ("2025-01-01", "2025-01-05", &"Europe/".repeat(20)),
    ] {
        let result = request(start, end, zone).window(&limits);
        assert!(
            matches!(result, Err(Error::InvalidRange(_))),
            "{start} {end} {zone}"
        );
    }
    let unbounded = Limits {
        max_range_days: i64::MAX,
        ..Default::default()
    };
    assert!(
        request("2025-01-01", "2027-02-01", "UTC")
            .window(&unbounded)
            .is_err()
    );
    assert!(
        serde_json::from_value::<RangeRequest>(
            json!({ "startDate": "2025-01-01", "endDate": "2025-01-02", "timeZone": "UTC", "limit": 5 })
        )
        .is_err()
    );
}

#[test]
fn windows_start_at_the_viewers_local_midnight() {
    let limits = Limits::default();
    for (zone, start, end, first, last) in [
        (
            "Europe/Prague",
            "2025-03-30",
            "2025-03-31",
            "2025-03-29T23:00:00Z",
            "2025-03-30T22:00:00Z",
        ),
        (
            "America/Los_Angeles",
            "2025-11-02",
            "2025-11-03",
            "2025-11-02T07:00:00Z",
            "2025-11-03T08:00:00Z",
        ),
        (
            "UTC",
            "2025-01-01",
            "2025-01-02",
            "2025-01-01T00:00:00Z",
            "2025-01-02T00:00:00Z",
        ),
    ] {
        let window = request(start, end, zone).window(&limits).unwrap();
        assert_eq!(window.start.format("%Y-%m-%dT%H:%M:%SZ").to_string(), first);
        assert_eq!(window.end.format("%Y-%m-%dT%H:%M:%SZ").to_string(), last);
    }
}

#[test]
fn ranges_are_half_open_and_include_events_crossing_a_boundary() {
    let mut connection = database();
    let before = add(
        &mut connection,
        false,
        "2025-01-09T10:00:00.000Z",
        "2025-01-10T00:00:00.000Z",
    );
    let crossing_start = add(
        &mut connection,
        false,
        "2025-01-09T23:00:00.000Z",
        "2025-01-10T01:00:00.000Z",
    );
    let inside = add(
        &mut connection,
        false,
        "2025-01-10T12:00:00.000Z",
        "2025-01-10T13:00:00.000Z",
    );
    let crossing_end = add(
        &mut connection,
        false,
        "2025-01-10T23:00:00.000Z",
        "2025-01-11T01:00:00.000Z",
    );
    let after = add(
        &mut connection,
        false,
        "2025-01-11T00:00:00.000Z",
        "2025-01-11T01:00:00.000Z",
    );
    let all_day_before = add(&mut connection, true, "2025-01-09", "2025-01-10");
    let multi_day = add(&mut connection, true, "2025-01-09", "2025-01-12");
    let all_day_after = add(&mut connection, true, "2025-01-11", "2025-01-12");

    let result = query(&connection, "2025-01-10", "2025-01-11", "UTC");
    let found = ids(&result);
    for expected in [&crossing_start, &inside, &crossing_end, &multi_day] {
        assert!(found.contains(&expected.as_str()), "{expected}");
    }
    for excluded in [&before, &after, &all_day_before, &all_day_after] {
        assert!(!found.contains(&excluded.as_str()), "{excluded}");
    }
    assert!(result.failed.is_empty());
}

#[test]
fn the_viewer_zone_decides_which_day_an_event_belongs_to() {
    let mut connection = database();
    let late = add(
        &mut connection,
        false,
        "2025-01-10T23:30:00.000Z",
        "2025-01-11T00:00:00.000Z",
    );
    assert!(ids(&query(&connection, "2025-01-10", "2025-01-11", "UTC")).contains(&late.as_str()));
    assert!(
        query(&connection, "2025-01-10", "2025-01-11", "Europe/Prague")
            .items
            .is_empty()
    );
    assert!(
        ids(&query(
            &connection,
            "2025-01-11",
            "2025-01-12",
            "Europe/Prague"
        ))
        .contains(&late.as_str())
    );
}
