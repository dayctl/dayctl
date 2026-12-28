mod refusals;

use super::*;

#[test]
fn created_series_expand_virtually_and_report_their_recurrence() {
    let mut connection = memory();
    let request = all_day(
        "2026-03-27",
        "2026-03-28",
        json!({ "frequency": "weekly", "interval": 2, "weekdays": ["friday"], "end": { "kind": "afterCount", "count": 3 } }),
    );

    let created = series_request::create(&mut connection, &request).unwrap();

    assert_eq!(count(&connection, "events"), 0);
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(created.calendar_id, LOCAL);
    let result = query(&connection, "2026-03-01", "2026-06-01", "UTC");
    assert_eq!(starts(&result), ["2026-03-27", "2026-04-10", "2026-04-24"]);
    for item in &result.items {
        let occurrence = item.occurrence.as_ref().unwrap();
        assert_eq!(item.event.id, created.series_id);
        assert_eq!(occurrence.series_id, created.series_id);
        assert_eq!(occurrence.recurrence.as_ref().unwrap().interval, 2);
    }
}

#[test]
fn a_weekly_series_keeps_its_wall_clock_time_across_daylight_saving() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "never" } },
    }));
    series_request::create(&mut connection, &request).unwrap();

    let result = query(&connection, "2026-03-23", "2026-04-07", "Europe/Prague");

    assert_eq!(
        starts(&result),
        [
            "2026-03-23T08:00:00.000Z",
            "2026-03-30T07:00:00.000Z",
            "2026-04-06T07:00:00.000Z"
        ]
    );
}

#[test]
fn monthly_patterns_yearly_and_until_dates_expand_correctly() {
    let mut connection = memory();
    let last_friday = all_day(
        "2026-03-27",
        "2026-03-28",
        json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": -1 }, "end": { "kind": "afterCount", "count": 3 } }),
    );
    let yearly_until = all_day(
        "2024-02-29",
        "2024-03-01",
        json!({ "frequency": "yearly", "interval": 1, "end": { "kind": "onDate", "date": "2032-12-31" } }),
    );
    series_request::create(&mut connection, &last_friday).unwrap();
    series_request::create(&mut connection, &yearly_until).unwrap();

    let result = query(&connection, "2026-03-01", "2026-07-01", "UTC");
    assert_eq!(starts(&result), ["2026-03-27", "2026-04-24", "2026-05-29"]);
    for (year, expected) in [(2024, 1), (2025, 0), (2028, 1), (2032, 1), (2033, 0)] {
        let leap = query(
            &connection,
            &format!("{year}-02-01"),
            &format!("{year}-04-01"),
            "UTC",
        );
        let february_29 = format!("{year}-02-29");
        let found = starts(&leap)
            .iter()
            .filter(|date| **date == february_29)
            .count();
        assert_eq!(found, expected, "{year}");
    }
}

#[test]
fn an_until_date_includes_the_whole_local_day() {
    let mut connection = memory();
    let request = series_request(json!({
        "startsAt": "2026-03-23T07:00:00.000Z",
        "endsAt": "2026-03-23T07:30:00.000Z",
        "timeZone": "America/Los_Angeles",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "onDate", "date": "2026-03-25" } },
    }));
    series_request::create(&mut connection, &request).unwrap();

    let result = query(
        &connection,
        "2026-03-22",
        "2026-03-30",
        "America/Los_Angeles",
    );

    assert_eq!(result.items.len(), 3);
}

#[test]
fn a_created_series_survives_a_restart() {
    let directory = TempDatabase::new();
    let request = all_day(
        "2026-03-27",
        "2026-03-28",
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 2 } }),
    );
    let created = directory
        .open()
        .with(|connection| series_request::create(connection, &request))
        .unwrap();

    let restarted = directory.open();
    let result = restarted
        .with(|connection| Ok(query(connection, "2026-03-01", "2026-04-30", "UTC")))
        .unwrap();

    assert_eq!(starts(&result), ["2026-03-27", "2026-03-28"]);
    assert_eq!(result.items[0].event.id, created.series_id);
    let zone = Zone::named("Europe/Prague").unwrap();
    assert!(matches!(zone, Zone::Named(_)));
}

#[test]
fn the_frontend_request_shape_creates_a_series_and_the_result_is_camel_case() {
    let payload = json!({
        "calendarId": LOCAL,
        "title": "Planning",
        "allDay": false,
        "startsAt": "2026-01-05T11:00:00.000Z",
        "endsAt": "2026-01-05T12:00:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": {
            "frequency": "weekly",
            "interval": 1,
            "weekdays": ["monday"],
            "end": { "kind": "onDate", "date": "2026-02-04" },
        },
    });
    let request: SeriesRequest = serde_json::from_value(payload).unwrap();
    let mut connection = memory();

    let created = series_request::create(&mut connection, &request).unwrap();

    let response = serde_json::to_value(&created).unwrap();
    assert_eq!(
        response,
        json!({ "seriesId": created.series_id, "calendarId": LOCAL })
    );
    let result = query(&connection, "2026-01-01", "2026-03-01", "Europe/Prague");
    assert_eq!(result.items.len(), 5);
}
