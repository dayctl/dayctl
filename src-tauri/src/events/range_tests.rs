use rusqlite::Connection;
use serde_json::{Value, json};

use super::model::EventInput;
use super::range::{self, RangeResult};
use super::range_request::RangeRequest;
use super::repository as events;
use super::series::{self, Details, SeriesInput};
use crate::database::{Error, migrations};
use crate::recurrence::{Limits, Recurrence, Schedule, Zone};

const LOCAL: &str = "local-personal";

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

fn request(start: &str, end: &str, zone: &str) -> RangeRequest {
    serde_json::from_value(json!({ "startDate": start, "endDate": end, "timeZone": zone })).unwrap()
}

fn add(connection: &mut Connection, all_day: bool, starts: &str, ends: &str) -> String {
    events::create(
        connection,
        EventInput {
            title: "Event".to_owned(),
            all_day,
            starts_at: starts.to_owned(),
            ends_at: ends.to_owned(),
            ..Default::default()
        },
    )
    .unwrap()
    .id
}

fn query(connection: &Connection, start: &str, end: &str, zone: &str) -> RangeResult {
    let limits = Limits::default();
    let window = request(start, end, zone).window(&limits).unwrap();
    range::list(connection, &window, &limits).unwrap()
}

fn ids(result: &RangeResult) -> Vec<&str> {
    result
        .items
        .iter()
        .map(|item| item.event.id.as_str())
        .collect()
}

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

#[test]
fn provider_expanded_instances_are_never_expanded_again() {
    let mut connection = database();
    let instance = add(
        &mut connection,
        false,
        "2025-01-10T09:00:00.000Z",
        "2025-01-10T10:00:00.000Z",
    );
    connection
        .execute(
            r#"UPDATE events SET recurrence = '["RRULE:FREQ=DAILY"]' WHERE id = ?1"#,
            [&instance],
        )
        .unwrap();
    let result = query(&connection, "2025-01-01", "2025-02-01", "UTC");
    assert_eq!(ids(&result), [instance.as_str()]);
    assert!(result.items[0].occurrence.is_none());
}

fn daily_series(connection: &mut Connection) -> String {
    series::create(
        connection,
        LOCAL,
        SeriesInput {
            details: Details {
                title: "Series".to_owned(),
                location: None,
                description: None,
            },
            schedule: Schedule::Timed {
                start: chrono::NaiveDate::from_ymd_opt(2025, 1, 1)
                    .unwrap()
                    .and_hms_opt(9, 0, 0)
                    .unwrap(),
                zone: Zone::Utc,
                seconds: 3_600,
            },
            recurrence: Recurrence {
                rule: Some("FREQ=DAILY".to_owned()),
                ..Default::default()
            },
        },
    )
    .unwrap()
    .id
}

#[test]
fn occurrences_keep_their_identity_across_overlapping_windows() {
    let mut connection = database();
    let series_id = daily_series(&mut connection);
    let first = query(&connection, "2025-01-05", "2025-01-12", "UTC");
    let second = query(&connection, "2025-01-08", "2025-01-15", "Europe/Prague");
    let identities = |result: &RangeResult| {
        result
            .items
            .iter()
            .map(|item| item.occurrence.as_ref().unwrap().id.clone())
            .collect::<Vec<_>>()
    };
    let shared: Vec<_> = identities(&first)
        .into_iter()
        .filter(|id| identities(&second).contains(id))
        .collect();
    assert_eq!(shared.len(), 4);
    assert_eq!(shared[0], format!("{series_id}/20250108T090000"));
    assert_eq!(identities(&first), {
        let mut sorted = identities(&first);
        sorted.sort();
        sorted
    });
}

#[test]
fn the_ipc_response_has_a_stable_camel_case_shape() {
    let mut connection = database();
    let plain = add(
        &mut connection,
        false,
        "2025-01-02T09:00:00.000Z",
        "2025-01-02T10:00:00.000Z",
    );
    let series_id = daily_series(&mut connection);
    let broken = daily_series(&mut connection);
    connection
        .execute(
            "UPDATE event_series SET rule = 'FREQ=HOURLY' WHERE id = ?1",
            [&broken],
        )
        .unwrap();
    let value: Value =
        serde_json::to_value(query(&connection, "2025-01-02", "2025-01-03", "UTC")).unwrap();
    let items = value["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let find = |id: &str| items.iter().find(|item| item["event"]["id"] == id).unwrap();
    assert!(find(&plain).get("occurrence").is_none());
    assert_eq!(
        find(&series_id)["occurrence"],
        json!({
            "id": format!("{series_id}/20250102T090000"),
            "seriesId": series_id,
            "originalStart": "20250102T090000",
            "revision": "1",
            "modified": false,
            "recurrence": { "frequency": "daily", "interval": 1, "end": { "kind": "never" } }
        })
    );
    assert_eq!(value["failed"][0]["seriesId"], broken);
    assert_eq!(value["failed"][0]["error"]["kind"], "unsupported");
}

#[test]
fn expansion_needs_no_connection_and_matches_the_combined_query() {
    let mut connection = database();
    daily_series(&mut connection);
    add(
        &mut connection,
        false,
        "2025-01-02T12:00:00.000Z",
        "2025-01-02T13:00:00.000Z",
    );
    let limits = Limits::default();
    let window = request("2025-01-01", "2025-01-08", "UTC")
        .window(&limits)
        .unwrap();
    let snapshot = range::snapshot(&connection, &window).unwrap();
    drop(connection);
    let result = range::resolve(snapshot, &window, &limits).unwrap();
    assert_eq!(result.items.len(), 8);
}

#[test]
fn too_many_occurrences_are_an_explicit_range_error() {
    let mut connection = database();
    for _ in 0..6 {
        daily_series(&mut connection);
    }
    let limits = Limits {
        max_occurrences: 100,
        ..Default::default()
    };
    let window = request("2025-01-01", "2025-03-01", "UTC")
        .window(&limits)
        .unwrap();
    let result = range::list(&connection, &window, &limits);
    assert!(matches!(result, Err(Error::InvalidRange(_))));
}

#[test]
#[ignore = "measurement: cargo test --release range_ipc_benchmark -- --ignored --nocapture"]
fn range_ipc_benchmark() {
    let mut connection = database();
    for index in 0..10_000 {
        let month = 1 + index % 12;
        let day = 1 + index % 28;
        add(
            &mut connection,
            false,
            &format!("2026-{month:02}-{day:02}T10:00:00.000Z"),
            &format!("2026-{month:02}-{day:02}T11:00:00.000Z"),
        );
    }
    let rules = [
        ("2015-01-05", "FREQ=DAILY"),
        ("2015-01-05", "FREQ=WEEKLY;BYDAY=MO,WE,FR"),
        ("2015-01-30", "FREQ=MONTHLY;BYDAY=-1FR"),
        ("2015-01-05", "FREQ=YEARLY"),
    ];
    for index in 0..200 {
        let (day, rule) = rules[index % rules.len()];
        let start = chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d")
            .unwrap()
            .and_hms_opt(9, 0, 0)
            .unwrap();
        series::create(
            &mut connection,
            LOCAL,
            SeriesInput {
                details: Details {
                    title: "Series".to_owned(),
                    location: None,
                    description: None,
                },
                schedule: Schedule::Timed {
                    start,
                    zone: Zone::named("Europe/Prague").unwrap(),
                    seconds: 3_600,
                },
                recurrence: Recurrence {
                    rule: Some(rule.to_owned()),
                    ..Default::default()
                },
            },
        )
        .unwrap();
    }

    let started = std::time::Instant::now();
    let everything = events::list(&mut connection).unwrap();
    let bytes = serde_json::to_vec(&everything).unwrap().len();
    println!(
        "list_events (ordinary events only): {} events, {} KiB, {:?}",
        everything.len(),
        bytes / 1024,
        started.elapsed()
    );

    let limits = Limits::default();
    for (label, start, end) in [
        ("one month", "2026-06-01", "2026-07-01"),
        ("six weeks", "2026-05-25", "2026-07-06"),
        ("one month in 2180", "2180-06-01", "2180-07-01"),
    ] {
        let window = request(start, end, "Europe/Prague")
            .window(&limits)
            .unwrap();
        let started = std::time::Instant::now();
        let snapshot = range::snapshot(&connection, &window).unwrap();
        let read = started.elapsed();
        let result = range::resolve(snapshot, &window, &limits).unwrap();
        let bytes = serde_json::to_vec(&result).unwrap().len();
        println!(
            "range {label}: {} items, {} failed, {} KiB, read {read:?}, total {:?}",
            result.items.len(),
            result.failed.len(),
            bytes / 1024,
            started.elapsed()
        );
    }
}
