use super::*;

fn rule(request: &SeriesRequest) -> String {
    request.series_input().unwrap().recurrence.rule.unwrap()
}

#[test]
fn builds_the_canonical_rule_for_every_supported_pattern() {
    let monday = "2026-03-23";
    let next = "2026-03-24";
    let cases = [
        (
            json!({ "frequency": "daily", "interval": 1, "end": { "kind": "never" } }),
            "FREQ=DAILY",
        ),
        (
            json!({ "frequency": "daily", "interval": 3, "end": { "kind": "afterCount", "count": 10 } }),
            "FREQ=DAILY;INTERVAL=3;COUNT=10",
        ),
        (
            json!({ "frequency": "weekly", "interval": 1, "end": { "kind": "never" } }),
            "FREQ=WEEKLY;BYDAY=MO",
        ),
        (
            json!({ "frequency": "weekly", "interval": 2, "weekdays": ["friday", "monday", "friday"], "end": { "kind": "never" } }),
            "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR",
        ),
        (
            json!({ "frequency": "monthly", "interval": 1, "end": { "kind": "never" } }),
            "FREQ=MONTHLY;BYMONTHDAY=23",
        ),
        (
            json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": 4 }, "end": { "kind": "never" } }),
            "FREQ=MONTHLY;BYDAY=4MO",
        ),
        (
            json!({ "frequency": "yearly", "interval": 2, "end": { "kind": "never" } }),
            "FREQ=YEARLY;INTERVAL=2",
        ),
        (
            json!({ "frequency": "weekly", "interval": 1, "end": { "kind": "onDate", "date": "2026-12-31" } }),
            "FREQ=WEEKLY;BYDAY=MO;UNTIL=20261231",
        ),
    ];
    for (recurrence, expected) in cases {
        assert_eq!(rule(&all_day(monday, next, recurrence)), expected);
    }
}

#[test]
fn builds_a_last_weekday_rule_only_for_the_last_weekday_of_a_month() {
    let monthly = json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": -1 }, "end": { "kind": "never" } });

    assert_eq!(
        rule(&all_day("2026-03-30", "2026-03-31", monthly.clone())),
        "FREQ=MONTHLY;BYDAY=-1MO"
    );
    assert!(
        all_day("2026-03-23", "2026-03-24", monthly)
            .series_input()
            .is_err()
    );
}

#[test]
fn zoned_series_end_at_the_end_of_the_local_day() {
    let request = series_request(json!({
        "timeZone": "America/Los_Angeles",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "onDate", "date": "2026-03-30" } },
    }));

    assert_eq!(rule(&request), "FREQ=DAILY;UNTIL=20260331T065959Z");
}

#[test]
fn rejects_inconsistent_and_out_of_range_configurations() {
    let monday = ("2026-03-23", "2026-03-24");
    let invalid = [
        json!({ "frequency": "daily", "interval": 0, "end": { "kind": "never" } }),
        json!({ "frequency": "daily", "interval": 1000, "end": { "kind": "never" } }),
        json!({ "frequency": "daily", "interval": 1, "weekdays": ["monday"], "end": { "kind": "never" } }),
        json!({ "frequency": "weekly", "interval": 1, "monthly": { "kind": "dayOfMonth" }, "end": { "kind": "never" } }),
        json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": 2 }, "end": { "kind": "never" } }),
        json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": 0 }, "end": { "kind": "never" } }),
        json!({ "frequency": "monthly", "interval": 1, "monthly": { "kind": "weekdayPosition", "position": 5 }, "end": { "kind": "never" } }),
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 0 } }),
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": 1000 } }),
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "onDate", "date": "2026-03-22" } }),
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "onDate", "date": "2026-3-30" } }),
        json!({ "frequency": "daily", "interval": 1, "end": { "kind": "onDate", "date": "2026-02-30" } }),
    ];
    for recurrence in invalid {
        let request = all_day(monday.0, monday.1, recurrence.clone());
        assert!(
            matches!(request.series_input(), Err(Error::Invalid(_))),
            "{recurrence}"
        );
    }
}

#[test]
fn rejects_unknown_fields_frequencies_and_invalid_schedules() {
    let unknown = json!({
        "calendarId": LOCAL, "title": "x", "allDay": true, "startsAt": "2026-03-23",
        "endsAt": "2026-03-24", "timeZone": "UTC", "extra": 1,
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "never" } },
    });
    assert!(serde_json::from_value::<SeriesRequest>(unknown).is_err());
    let hourly = json!({ "frequency": "hourly", "interval": 1, "end": { "kind": "never" } });
    assert!(serde_json::from_value::<RecurrenceConfig>(hourly).is_err());
    for overrides in [
        json!({ "timeZone": "Mars/Olympus" }),
        json!({ "timeZone": "Floating" }),
        json!({ "timeZone": "Europe/".repeat(20) }),
        json!({ "endsAt": "2026-03-23T08:00:00.000Z" }),
        json!({ "startsAt": "not a date" }),
        json!({ "allDay": true, "startsAt": "2026-03-23", "endsAt": "2026-03-23" }),
    ] {
        assert!(
            series_request(overrides.clone()).series_input().is_err(),
            "{overrides}"
        );
    }
}

#[test]
fn describes_only_the_rules_it_can_generate() {
    let schedule = Schedule::AllDay {
        start: NaiveDate::from_ymd_opt(2026, 3, 27).unwrap(),
        days: 1,
    };
    for rule in [
        "FREQ=DAILY",
        "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;COUNT=4",
        "FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20261231",
        "FREQ=MONTHLY;BYMONTHDAY=27",
        "FREQ=YEARLY",
    ] {
        let config = RecurrenceConfig::from_rule(rule, &schedule).unwrap();
        assert_eq!(config.rule(&schedule).unwrap(), rule);
    }
    for rule in [
        "FREQ=WEEKLY",
        "FREQ=MONTHLY;BYDAY=1FR,-1FR",
        "FREQ=MONTHLY;BYMONTHDAY=1",
        "FREQ=DAILY;BYHOUR=9",
        "FREQ=YEARLY;BYMONTH=1",
        "FREQ=HOURLY",
        "INTERVAL=2",
        "FREQ=DAILY;INTERVAL=1",
    ] {
        assert_eq!(RecurrenceConfig::from_rule(rule, &schedule), None, "{rule}");
    }
}
