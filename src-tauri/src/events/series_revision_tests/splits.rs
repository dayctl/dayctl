mod refusals;

use super::*;

fn split_at(connection: &mut Connection, series: &str, original: &str) -> Result<Outcome> {
    let schedule = load(connection, series).unwrap().schedule;
    let day = schedule
        .parse_position(original)
        .unwrap()
        .format("%Y-%m-%d")
        .to_string();
    let next = (schedule.parse_position(original).unwrap() + chrono::TimeDelta::days(1))
        .format("%Y-%m-%d")
        .to_string();

    change(
        connection,
        series,
        original,
        "following",
        same_day("Tail", &day, &next),
    )
}

fn assert_union_unchanged(
    connection: &mut Connection,
    series: &str,
    original: &str,
    years: i64,
    rules: (&str, Option<&str>),
) {
    let until = horizon(connection, series, years);
    let before = members(connection, series, until);
    let outcome = split_at(connection, series, original).unwrap();
    let created = outcome.created_series_id.unwrap();
    let mut union = members(connection, series, until);

    assert!(union.is_disjoint(&members(connection, &created, until)));
    union.extend(members(connection, &created, until));

    assert_eq!(union, before);
    assert_eq!(rule(connection, series).as_deref(), Some(rules.0));
    assert_eq!(
        rule(connection, &created).as_deref(),
        rules.1.or(Some(rules.0))
    );
}

#[test]
fn long_intervals_split_by_construction_without_a_comparison_window() {
    let cases = [
        (
            json!({ "frequency": "yearly", "interval": 7, "end": { "kind": "never" } }),
            "20400323",
            "FREQ=YEARLY;INTERVAL=7;COUNT=2",
            Some("FREQ=YEARLY;INTERVAL=7"),
            300,
        ),
        (
            json!({ "frequency": "daily", "interval": 400, "end": { "kind": "never" } }),
            "20290705",
            "FREQ=DAILY;INTERVAL=400;COUNT=3",
            Some("FREQ=DAILY;INTERVAL=400"),
            200,
        ),
        (
            json!({ "frequency": "monthly", "interval": 13, "end": { "kind": "afterCount", "count": 10 } }),
            "20290623",
            "FREQ=MONTHLY;INTERVAL=13;BYMONTHDAY=23;COUNT=3",
            Some("FREQ=MONTHLY;INTERVAL=13;BYMONTHDAY=23;COUNT=7"),
            100,
        ),
        (
            json!({
                "frequency": "weekly",
                "interval": 3,
                "weekdays": ["monday", "friday"],
                "end": { "kind": "never" },
            }),
            "20260417",
            "FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,FR;COUNT=3",
            Some("FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,FR"),
            30,
        ),
    ];

    for (recurrence, original, head, tail, years) in cases {
        let mut connection = memory();
        let series = daily(&mut connection, recurrence);
        assert_union_unchanged(&mut connection, &series, original, years, (head, tail));
    }
}

#[test]
fn a_finite_split_keeps_until_and_every_occurrence_exactly_once() {
    let mut connection = memory();
    let series = daily(
        &mut connection,
        json!({ "frequency": "daily", "interval": 9, "end": { "kind": "onDate", "date": "2027-06-30" } }),
    );
    let until = horizon(&connection, &series, 3);
    let before = members(&connection, &series, until);
    let outcome = split_at(&mut connection, &series, "20260401").unwrap();
    let created = outcome.created_series_id.unwrap();

    let mut union = members(&connection, &series, until);
    union.extend(members(&connection, &created, until));
    assert_eq!(union, before);
    assert!(
        rule(&connection, &created)
            .unwrap()
            .contains("UNTIL=20270630")
    );
}

#[test]
fn exceptions_follow_their_occurrences_across_a_split() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    change(
        &mut connection,
        &series,
        "20260330",
        "occurrence",
        same_day("Late", "2026-03-31", "2026-04-01"),
    )
    .unwrap();
    remove(&mut connection, &series, "20260402", "occurrence").unwrap();

    let created = split_at(&mut connection, &series, "20260328")
        .unwrap()
        .created_series_id
        .unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(exceptions(&connection, &created), ["20260330", "20260402"]);
    assert_eq!(count(&connection, "event_exceptions"), 3);
}

#[test]
fn a_split_keeps_the_last_occurrence_of_an_until_series_when_the_time_changes() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": {
            "frequency": "weekly",
            "interval": 1,
            "end": { "kind": "onDate", "date": "2026-04-20" },
        },
    }));
    let series = create(&mut connection, &request).unwrap().series_id;
    let later = json!({
        "title": "Later",
        "allDay": false,
        "startsAt": "2026-04-06T08:00:00.000Z",
        "endsAt": "2026-04-06T08:30:00.000Z",
    });
    let request = update_request(
        &connection,
        &series,
        "20260406T090000",
        "following",
        later,
        json!({ "timeZone": "Europe/Prague" }),
    );

    let created = series_edit_request::update(&mut connection, &request)
        .unwrap()
        .created_series_id
        .unwrap();
    let until = horizon(&connection, &created, 1);
    let tail = members(&connection, &created, until);

    assert_eq!(tail.len(), 3);
    assert_eq!(tail.last().unwrap().to_string(), "2026-04-20 10:00:00");
}
