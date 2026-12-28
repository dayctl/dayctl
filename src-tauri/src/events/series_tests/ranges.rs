use super::*;

#[test]
fn range_reports_failed_series_apart_from_empty_ones() {
    let mut connection = database();
    let legacy = events::create(
        &mut connection,
        single("2025-01-02T08:00:00Z", "2025-01-02T09:00:00Z"),
    )
    .unwrap();
    connection
        .execute(
            r#"UPDATE events SET recurrence = '["RRULE:FREQ=DAILY"]' WHERE id = ?1"#,
            [&legacy.id],
        )
        .unwrap();
    let utc = timed("2025-01-01 09:00", "UTC");
    series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    series::create(
        &mut connection,
        LOCAL,
        daily(timed("2030-01-01 09:00", "UTC")),
    )
    .unwrap();
    let mut hourly = daily(utc);
    hourly.recurrence.rule = Some("FREQ=HOURLY".to_owned());
    let unsupported = series::create(&mut connection, LOCAL, hourly).unwrap();
    let corrupt = series::create(&mut connection, LOCAL, daily(utc)).unwrap();
    connection
        .execute(
            "UPDATE event_series SET time_kind = 'zoned', time_zone = 'Mars/Olympus',
             starts = '2025-01-01T09:00:00' WHERE id = ?1",
            [&corrupt.id],
        )
        .unwrap();

    let result = range_of(&connection, "2025-01-02", "2025-01-03");
    let starts: Vec<_> = result
        .items
        .iter()
        .map(|item| item.event.content.starts_at.as_str())
        .collect();
    assert_eq!(
        starts,
        ["2025-01-02T08:00:00.000Z", "2025-01-02T09:00:00.000Z"]
    );
    let mut failed: Vec<_> = result.failed.iter().map(|item| &item.series_id).collect();
    failed.sort();
    let mut expected = vec![&unsupported.id, &corrupt.id];
    expected.sort();
    assert_eq!(failed, expected);
    assert!(result.failed.iter().all(|item| item.calendar_id == LOCAL));
}

#[test]
#[ignore = "measurement: cargo test --release range_benchmark -- --ignored --nocapture"]
fn range_benchmark() {
    let mut connection = database();
    for index in 0..10_000 {
        let day = 1 + index % 28;
        events::create(
            &mut connection,
            single(
                &format!("2026-{:02}-{day:02}T10:00:00Z", 1 + index % 12),
                &format!("2026-{:02}-{day:02}T11:00:00Z", 1 + index % 12),
            ),
        )
        .unwrap();
    }
    let rules = [
        ("2015-01-05 09:00", "FREQ=DAILY"),
        ("2015-01-05 09:00", "FREQ=WEEKLY;BYDAY=MO,WE,FR"),
        ("2015-01-30 09:00", "FREQ=MONTHLY;BYDAY=-1FR"),
        ("2015-01-05 09:00", "FREQ=YEARLY"),
    ];
    for index in 0..200 {
        let (start, rule) = rules[index % rules.len()];
        let mut input = daily(timed(start, "Europe/Prague"));
        input.recurrence.rule = Some(rule.to_owned());
        series::create(&mut connection, LOCAL, input).unwrap();
    }
    let measure = |connection: &Connection, label: &str, start: &str, end: &str| {
        let started = std::time::Instant::now();
        let result = range_of(connection, start, end);
        println!(
            "{label}: {} items, {} failed, {:?}",
            result.items.len(),
            result.failed.len(),
            started.elapsed()
        );
    };
    measure(
        &connection,
        "10000 events + 200 series, 42 days",
        "2026-06-01",
        "2026-07-13",
    );
    connection.execute("DELETE FROM events", []).unwrap();
    measure(
        &connection,
        "200 series, 42 days in 2180",
        "2180-06-01",
        "2180-07-13",
    );
    connection.execute("DELETE FROM event_series", []).unwrap();
    for _ in 0..200 {
        let mut input = daily(timed("1904-02-29 09:00", "Europe/Prague"));
        input.recurrence.rule = Some("FREQ=DAILY;BYMONTH=2;BYMONTHDAY=29;BYDAY=MO".to_owned());
        series::create(&mut connection, LOCAL, input).unwrap();
    }
    measure(
        &connection,
        "200 sparse series from 1904, 42 days in 2026",
        "2026-06-01",
        "2026-07-13",
    );
}
