use std::collections::BTreeSet;

use chrono::NaiveDateTime;
use rusqlite::Connection;
use serde_json::{Value, json};

use super::series::{Details, SeriesInput, save};
use super::series_create_tests::{LOCAL, count, memory, series_request};
use super::series_edit_request::{self, DeleteRequest};
use super::series_mutation::Outcome;
use super::series_mutation_tests::{
    change, counted, daily, day_event, exceptions, kind, never, remove, revision, rule, same_day,
    token, update_request,
};
use super::series_request::create;
use super::series_rows::load;
use crate::database::{MutationKind, Result};
use crate::recurrence::{self, Recurrence, Schedule};

fn stale_update(
    connection: &mut Connection,
    series: &str,
    original: &str,
    scope: &str,
    expected: &str,
) -> Result<Outcome> {
    let request = update_request(
        connection,
        series,
        original,
        scope,
        day_event("x", "2026-03-24", "2026-03-25"),
        json!({ "expectedRevision": expected }),
    );
    series_edit_request::update(connection, &request)
}

fn stale_delete(
    connection: &mut Connection,
    series: &str,
    original: &str,
    scope: &str,
    expected: &str,
) -> Result<Outcome> {
    let request: DeleteRequest = serde_json::from_value(json!({
        "seriesId": series,
        "originalStart": original,
        "expectedRevision": expected,
        "scope": scope,
    }))
    .unwrap();
    series_edit_request::delete(connection, &request)
}

fn snapshot(connection: &Connection, series: &str) -> (String, Option<String>, Vec<String>, i64) {
    (
        revision(connection, series),
        rule(connection, series),
        exceptions(connection, series),
        count(connection, "event_series"),
    )
}

fn members(
    connection: &Connection,
    series: &str,
    horizon: NaiveDateTime,
) -> BTreeSet<NaiveDateTime> {
    let loaded = load(connection, series).unwrap();

    recurrence::positions(&loaded.schedule, &loaded.recurrence, horizon).unwrap()
}

fn horizon(connection: &Connection, series: &str, years: i64) -> NaiveDateTime {
    load(connection, series).unwrap().schedule.position() + chrono::TimeDelta::days(365 * years)
}

#[test]
fn every_series_and_exception_write_changes_the_revision_and_reads_do_not() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let created = revision(&connection, &series);
    assert_eq!(revision(&connection, &series), created);

    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let cancelled = revision(&connection, &series);
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        same_day("Moved", "2026-03-26", "2026-03-27"),
    )
    .unwrap();
    let edited = revision(&connection, &series);
    change(
        &mut connection,
        &series,
        "20260325",
        "series",
        same_day("All", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let all = [created, cancelled, edited, revision(&connection, &series)];
    assert_eq!(all.iter().collect::<BTreeSet<_>>().len(), 4);
}

#[test]
fn a_stale_revision_is_refused_for_every_scope_and_writes_nothing() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(6));
    let old = revision(&connection, &series);
    remove(&mut connection, &series, "20260325", "occurrence").unwrap();
    let before = snapshot(&connection, &series);

    for scope in ["occurrence", "following", "series"] {
        assert_eq!(
            kind(stale_update(
                &mut connection,
                &series,
                "20260326",
                scope,
                &old
            )),
            MutationKind::Stale,
            "update {scope}"
        );
        assert_eq!(
            kind(stale_delete(
                &mut connection,
                &series,
                "20260326",
                scope,
                &old
            )),
            MutationKind::Stale,
            "delete {scope}"
        );
    }

    assert_eq!(snapshot(&connection, &series), before);
}

#[test]
fn the_second_of_two_concurrent_writers_is_refused() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let seen_by_both = revision(&connection, &series);

    stale_update(
        &mut connection,
        &series,
        "20260324",
        "occurrence",
        &seen_by_both,
    )
    .unwrap();
    let after_first = snapshot(&connection, &series);

    assert_eq!(
        kind(stale_update(
            &mut connection,
            &series,
            "20260325",
            "following",
            &seen_by_both
        )),
        MutationKind::Stale
    );
    assert_eq!(snapshot(&connection, &series), after_first);
}

#[test]
fn a_malformed_revision_is_an_invalid_identity() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    for expected in ["", "abc", "-", "1.5"] {
        assert_eq!(
            kind(stale_update(
                &mut connection,
                &series,
                "20260324",
                "occurrence",
                expected
            )),
            MutationKind::InvalidOccurrence
        );
    }
}

#[test]
fn the_outcome_carries_the_new_revision_and_position_for_the_next_save() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    let first = change(
        &mut connection,
        &series,
        "20260325",
        "series",
        same_day("Later", "2026-03-26", "2026-03-27"),
    )
    .unwrap();
    assert_eq!(first.revision, revision(&connection, &series));
    assert_eq!(first.original_start, "20260326");

    let next = stale_update(
        &mut connection,
        &series,
        &first.original_start,
        "occurrence",
        &first.revision,
    )
    .unwrap();
    assert_eq!(next.original_start, "20260326");
    assert_eq!(next.revision, revision(&connection, &series));

    let split = stale_update(
        &mut connection,
        &series,
        "20260328",
        "following",
        &next.revision,
    )
    .unwrap();
    let created = split.created_series_id.clone().unwrap();
    assert_eq!(split.series_id, created);
    assert_eq!(split.revision, revision(&connection, &created));
    assert_eq!(split.original_start, "20260324");
}

#[test]
fn a_discard_confirmation_is_bound_to_the_exact_request() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let request = |connection: &Connection, scope: &str, original: &str, event: Value, extra| {
        update_request(connection, &series, original, scope, event, extra)
    };
    let asked = request(
        &connection,
        "series",
        "20260323",
        event.clone(),
        json!({ "recurrence": every_other }),
    );
    let consent = token(series_edit_request::update(&mut connection, &asked));
    let before = snapshot(&connection, &series);

    let variants = [
        request(
            &connection,
            "series",
            "20260323",
            day_event("renamed", "2026-03-23", "2026-03-24"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
        request(
            &connection,
            "series",
            "20260323",
            event.clone(),
            json!({
                "recurrence": { "frequency": "daily", "interval": 3, "end": { "kind": "never" } },
                "discardConfirmation": consent,
            }),
        ),
        request(
            &connection,
            "following",
            "20260323",
            day_event("x", "2026-03-23", "2026-03-24"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
        request(
            &connection,
            "series",
            "20260325",
            day_event("x", "2026-03-25", "2026-03-26"),
            json!({ "recurrence": every_other, "discardConfirmation": consent }),
        ),
    ];
    for variant in &variants {
        let other = token(series_edit_request::update(&mut connection, variant));
        assert_ne!(other, consent);
    }
    assert_eq!(snapshot(&connection, &series), before);

    let confirmed = request(
        &connection,
        "series",
        "20260323",
        event,
        json!({ "recurrence": every_other, "discardConfirmation": consent }),
    );
    assert_eq!(
        series_edit_request::update(&mut connection, &confirmed)
            .unwrap()
            .removed_exceptions,
        1
    );
}

#[test]
fn a_discard_confirmation_does_not_survive_a_change_of_the_series() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let asked = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event.clone(),
        json!({ "recurrence": every_other }),
    );
    let consent = token(series_edit_request::update(&mut connection, &asked));
    let seen = revision(&connection, &series);
    remove(&mut connection, &series, "20260330", "occurrence").unwrap();
    let before = snapshot(&connection, &series);

    let retry = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event,
        json!({
            "recurrence": every_other,
            "discardConfirmation": consent,
            "expectedRevision": seen,
        }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &retry)),
        MutationKind::Stale
    );
    assert_eq!(snapshot(&connection, &series), before);
}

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
fn a_split_rule_that_cannot_be_proven_equivalent_is_refused_and_writes_nothing() {
    let mut connection = memory();
    let schedule = Schedule::AllDay {
        start: chrono::NaiveDate::from_ymd_opt(2026, 3, 31).unwrap(),
        days: 1,
    };
    let series = "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e";
    save(
        &connection,
        LOCAL,
        series,
        &SeriesInput {
            details: Details {
                title: "Last weekday".to_owned(),
                location: None,
                description: None,
            },
            schedule,
            recurrence: Recurrence {
                rule: Some("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1".to_owned()),
                rdates: Vec::new(),
                exdates: Vec::new(),
            },
        },
    )
    .unwrap();
    let before = snapshot(&connection, series);

    assert_eq!(
        kind(split_at(&mut connection, series, "20260529")),
        MutationKind::Unsupported
    );
    assert_eq!(snapshot(&connection, series), before);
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

#[test]
fn counted_splits_cannot_leave_an_empty_or_negative_tail() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(3));
    let outcome = split_at(&mut connection, &series, "20260325").unwrap();
    let created = outcome.created_series_id.unwrap();

    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=1")
    );
    assert_eq!(
        kind(split_at(&mut connection, &series, "20260325")),
        MutationKind::Stale
    );
}
