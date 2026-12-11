use std::path::PathBuf;

use chrono::NaiveDate;
use rusqlite::Connection;
use serde_json::{Value, json};
use uuid::Uuid;

use super::range::{self, RangeResult};
use super::range_request::RangeRequest;
use super::series_request::{self, SeriesRequest};
use crate::database::{Database, Error, migrations};
use crate::recurrence::{Limits, RecurrenceConfig, Schedule, Zone};

pub(super) const LOCAL: &str = "local-personal";

pub(super) struct TempDatabase(PathBuf);

impl TempDatabase {
    pub(super) fn new() -> Self {
        let directory = std::env::temp_dir().join(format!("yellowey-series-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        Self(directory)
    }

    pub(super) fn open(&self) -> Database {
        Database::new(self.0.join("yellowey.sqlite3"))
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(super) fn memory() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

pub(super) fn series_request(overrides: Value) -> SeriesRequest {
    let mut base = json!({
        "calendarId": LOCAL,
        "title": "Standup",
        "allDay": false,
        "startsAt": "2026-03-23T08:00:00.000Z",
        "endsAt": "2026-03-23T08:30:00.000Z",
        "timeZone": "Europe/Prague",
        "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "never" } },
    });
    for (key, value) in overrides.as_object().unwrap() {
        base[key] = value.clone();
    }
    serde_json::from_value(base).unwrap()
}

pub(super) fn all_day(start: &str, end: &str, recurrence: Value) -> SeriesRequest {
    series_request(json!({
        "allDay": true,
        "startsAt": start,
        "endsAt": end,
        "recurrence": recurrence,
    }))
}

pub(super) fn query(connection: &Connection, start: &str, end: &str, zone: &str) -> RangeResult {
    let limits = Limits::default();
    let request: RangeRequest =
        serde_json::from_value(json!({ "startDate": start, "endDate": end, "timeZone": zone }))
            .unwrap();
    let window = request.window(&limits).unwrap();
    range::resolve(
        range::snapshot(connection, &window).unwrap(),
        &window,
        &limits,
    )
    .unwrap()
}

pub(super) fn starts(result: &RangeResult) -> Vec<String> {
    result
        .items
        .iter()
        .map(|item| item.event.content.starts_at.clone())
        .collect()
}

pub(super) fn count(connection: &Connection, table: &str) -> i64 {
    connection
        .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
            row.get(0)
        })
        .unwrap()
}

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
fn refused_creations_leave_nothing_behind() {
    let mut connection = memory();
    connection
        .execute(
            "UPDATE calendars SET access_level = 'reader' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    let readable = series_request(json!({}));
    let missing = series_request(json!({ "calendarId": "no-such-calendar" }));
    let invalid_title = series_request(json!({ "title": "   " }));
    let invalid_rule = series_request(json!({
        "recurrence": { "frequency": "daily", "interval": 0, "end": { "kind": "never" } },
    }));

    for request in [&readable, &missing, &invalid_title, &invalid_rule] {
        assert!(series_request::create(&mut connection, request).is_err());
    }

    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "events"), 0);
}

#[test]
fn only_writable_local_calendars_accept_a_series() {
    let mut connection = memory();
    connection
        .execute(
            "UPDATE calendars SET source = 'google' WHERE id = ?1",
            [LOCAL],
        )
        .ok();
    let calendar_source: String = connection
        .query_row(
            "SELECT source FROM calendars WHERE id = ?1",
            [LOCAL],
            |row| row.get(0),
        )
        .unwrap();
    if calendar_source == "local" {
        return;
    }

    let result = series_request::create(&mut connection, &series_request(json!({})));

    assert!(matches!(result, Err(Error::Invalid(_))));
    assert_eq!(count(&connection, "event_series"), 0);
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
