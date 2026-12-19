use rusqlite::Connection;
use serde_json::{Value, json};

use super::range::RangeResult;
use super::repository;
use super::series_create_tests::{
    LOCAL, TempDatabase, all_day, count, memory, query, series_request, starts,
};
use super::series_edit_request::{self, DeleteRequest, UpdateRequest};
use super::series_mutation::Outcome;
use super::series_request::create;
use crate::calendars::model::{AccessLevel, ExternalCalendar};
use crate::calendars::repository as calendars;
use crate::database::{Error, MutationKind, Result};

const NEVER: &str = r#"{ "frequency": "daily", "interval": 1, "end": { "kind": "never" } }"#;

pub(super) fn daily(connection: &mut Connection, recurrence: Value) -> String {
    create(connection, &all_day("2026-03-23", "2026-03-24", recurrence))
        .unwrap()
        .series_id
}

pub(super) fn never() -> Value {
    serde_json::from_str(NEVER).unwrap()
}

pub(super) fn counted(count: u32) -> Value {
    json!({ "frequency": "daily", "interval": 1, "end": { "kind": "afterCount", "count": count } })
}

pub(super) fn day_event(title: &str, start: &str, end: &str) -> Value {
    json!({ "title": title, "allDay": true, "startsAt": start, "endsAt": end })
}

pub(super) fn same_day(title: &str, day: &str, next: &str) -> Value {
    day_event(title, day, next)
}

pub(super) fn revision(connection: &Connection, series: &str) -> String {
    connection
        .query_row(
            "SELECT revision FROM event_series WHERE id = ?1",
            [series],
            |row| row.get::<_, i64>(0),
        )
        .map_or_else(|_| "1".to_owned(), |value| value.to_string())
}

pub(super) fn update_request(
    connection: &Connection,
    series: &str,
    original: &str,
    scope: &str,
    event: Value,
    extra: Value,
) -> UpdateRequest {
    let mut value = json!({
        "seriesId": series,
        "originalStart": original,
        "expectedRevision": revision(connection, series),
        "scope": scope,
        "event": event,
        "timeZone": "UTC",
    });
    for (key, item) in extra.as_object().into_iter().flatten() {
        value[key] = item.clone();
    }
    serde_json::from_value(value).unwrap()
}

pub(super) fn change(
    connection: &mut Connection,
    series: &str,
    original: &str,
    scope: &str,
    event: Value,
) -> Result<Outcome> {
    series_edit_request::update(
        connection,
        &update_request(connection, series, original, scope, event, json!({})),
    )
}

pub(super) fn remove(
    connection: &mut Connection,
    series: &str,
    original: &str,
    scope: &str,
) -> Result<Outcome> {
    let request: DeleteRequest = serde_json::from_value(json!({
        "seriesId": series,
        "originalStart": original,
        "expectedRevision": revision(connection, series),
        "scope": scope,
    }))
    .unwrap();
    series_edit_request::delete(connection, &request)
}

pub(super) fn token(result: Result<Outcome>) -> String {
    match result {
        Err(Error::Confirmation(token)) => token,
        other => panic!("expected a confirmation request, got {other:?}"),
    }
}

pub(super) fn kind(result: Result<Outcome>) -> MutationKind {
    match result {
        Err(Error::Mutation(kind, _)) => kind,
        Err(Error::Confirmation(_)) => MutationKind::Orphaned,
        other => panic!("expected a structured refusal, got {other:?}"),
    }
}

fn move_to_google_calendar(connection: &mut Connection, series: &str) {
    let account = "12345678-1234-1234-1234-123456789012";
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'google', 'subject', 'a@example.test', 'connected', 'c', 'u')",
            [account],
        )
        .unwrap();
    calendars::sync_external(
        connection,
        account,
        vec![ExternalCalendar {
            rename_scope: None,
            provider_calendar_id: "remote".to_owned(),
            name: "Remote".to_owned(),
            access_level: AccessLevel::Owner,
            color: None,
        }],
    )
    .unwrap();
    connection
        .execute(
            "UPDATE event_series SET calendar_id = (SELECT id FROM calendars WHERE source = 'google') WHERE id = ?1",
            [series],
        )
        .unwrap();
}

pub(super) fn window(connection: &Connection) -> RangeResult {
    query(connection, "2026-03-01", "2026-04-30", "UTC")
}

pub(super) fn dated(connection: &Connection) -> Vec<(String, String)> {
    window(connection)
        .items
        .iter()
        .map(|item| {
            (
                item.event.content.title.clone(),
                item.event.content.starts_at.clone(),
            )
        })
        .collect()
}

pub(super) fn rule(connection: &Connection, series: &str) -> Option<String> {
    connection
        .query_row(
            "SELECT rule FROM event_series WHERE id = ?1",
            [series],
            |row| row.get(0),
        )
        .unwrap()
}

pub(super) fn exceptions(connection: &Connection, series: &str) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT position FROM event_exceptions WHERE series_id = ?1 ORDER BY position")
        .unwrap();
    statement
        .query_map([series], |row| row.get(0))
        .unwrap()
        .collect::<std::result::Result<_, _>>()
        .unwrap()
}

#[test]
fn one_occurrence_moves_changes_again_and_is_cancelled_without_touching_the_series() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("Moved", "2026-03-30", "2026-03-31"),
    )
    .unwrap();
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("Moved twice", "2026-03-30", "2026-03-31"),
    )
    .unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260325"]);
    let result = window(&connection);
    let moved: Vec<_> = result
        .items
        .iter()
        .filter(|item| item.event.content.title == "Moved twice")
        .collect();
    assert_eq!(moved.len(), 1);
    let occurrence = moved[0].occurrence.as_ref().unwrap();
    assert_eq!(
        (occurrence.id.as_str(), occurrence.modified),
        (format!("{series}/20260325").as_str(), true)
    );
    assert!(!starts(&result).contains(&"2026-03-25".to_owned()));
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
    assert_eq!(count(&connection, "events"), 0);

    remove(&mut connection, &series, "20260326", "occurrence").unwrap();
    remove(&mut connection, &series, "20260325", "occurrence").unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260325", "20260326"]);
    let titles: Vec<_> = dated(&connection).into_iter().map(|item| item.1).collect();
    assert!(!titles.contains(&"2026-03-26".to_owned()));
    assert_eq!(titles.iter().filter(|day| *day == "2026-03-30").count(), 1);
    assert_eq!(
        kind(remove(&mut connection, &series, "20260326", "occurrence")),
        MutationKind::Stale
    );
}

#[test]
fn identities_are_validated_before_anything_is_written() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(3));
    let event = day_event("x", "2026-03-23", "2026-03-24");

    for original in ["2026-03-24", "20260324T090000", "", "20261340"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                original,
                "occurrence",
                event.clone()
            )),
            MutationKind::InvalidOccurrence
        );
    }
    for original in ["20260322", "20260401"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                original,
                "series",
                event.clone()
            )),
            MutationKind::Stale
        );
    }
    assert_eq!(
        kind(change(
            &mut connection,
            "not-a-uuid",
            "20260324",
            "series",
            event.clone()
        )),
        MutationKind::InvalidOccurrence
    );
    assert_eq!(
        kind(remove(
            &mut connection,
            "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
            "20260324",
            "series"
        )),
        MutationKind::Stale
    );
    assert_eq!(count(&connection, "event_exceptions"), 0);
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
}

#[test]
fn calendars_that_cannot_be_written_refuse_every_scope() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let event = day_event("x", "2026-03-24", "2026-03-25");

    connection
        .execute(
            "UPDATE calendars SET access_level = 'reader' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    for scope in ["occurrence", "following", "series"] {
        assert_eq!(
            kind(change(
                &mut connection,
                &series,
                "20260324",
                scope,
                event.clone()
            )),
            MutationKind::Permission
        );
        assert_eq!(
            kind(remove(&mut connection, &series, "20260324", scope)),
            MutationKind::Permission
        );
    }
    connection
        .execute(
            "UPDATE calendars SET access_level = 'owner' WHERE id = ?1",
            [LOCAL],
        )
        .unwrap();
    move_to_google_calendar(&mut connection, &series);
    assert_eq!(
        kind(remove(&mut connection, &series, "20260324", "series")),
        MutationKind::Unsupported
    );
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn a_series_edit_shifts_the_schedule_and_keeps_valid_exceptions() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "never" } },
    }));
    let series = create(&mut connection, &request).unwrap().series_id;
    remove(&mut connection, &series, "20260330T090000", "occurrence").unwrap();
    let event = json!({
        "title": "Planning",
        "allDay": false,
        "startsAt": "2026-04-06T08:30:00.000Z",
        "endsAt": "2026-04-06T09:00:00.000Z",
    });
    let request = update_request(
        &connection,
        &series,
        "20260406T090000",
        "series",
        event,
        json!({ "timeZone": "Europe/Prague" }),
    );

    series_edit_request::update(&mut connection, &request).unwrap();

    assert_eq!(exceptions(&connection, &series), ["20260330T103000"]);
    let result = query(&connection, "2026-03-23", "2026-04-13", "Europe/Prague");
    assert_eq!(
        starts(&result),
        ["2026-03-23T09:30:00.000Z", "2026-04-06T08:30:00.000Z"]
    );
    assert!(
        result
            .items
            .iter()
            .all(|item| item.event.content.title == "Planning")
    );
}

#[test]
fn a_rule_change_that_would_orphan_exceptions_needs_an_explicit_resolution() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let event = day_event("x", "2026-03-23", "2026-03-24");
    let rejected = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event.clone(),
        json!({ "recurrence": every_other }),
    );

    let confirmation = token(series_edit_request::update(&mut connection, &rejected));
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));

    let accepted = update_request(
        &connection,
        &series,
        "20260323",
        "series",
        event,
        json!({ "recurrence": every_other, "discardConfirmation": confirmation }),
    );
    let outcome = series_edit_request::update(&mut connection, &accepted).unwrap();

    assert_eq!(outcome.removed_exceptions, 1);
    assert!(exceptions(&connection, &series).is_empty());
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;INTERVAL=2")
    );
}

#[test]
fn an_occurrence_cannot_change_the_repeat_pattern() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let weekly = json!({ "frequency": "weekly", "interval": 1, "end": { "kind": "never" } });
    let request = update_request(
        &connection,
        &series,
        "20260324",
        "occurrence",
        day_event("x", "2026-03-24", "2026-03-25"),
        json!({ "recurrence": weekly }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &request)),
        MutationKind::Unsupported
    );
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn deleting_a_series_removes_its_exceptions_in_the_same_transaction() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    change(
        &mut connection,
        &series,
        "20260325",
        "occurrence",
        day_event("m", "2026-03-26", "2026-03-27"),
    )
    .unwrap();

    let outcome = remove(&mut connection, &series, "20260326", "series").unwrap();

    assert!(outcome.deleted);
    assert_eq!(outcome.removed_exceptions, 2);
    assert_eq!(count(&connection, "event_series"), 0);
    assert_eq!(count(&connection, "event_exceptions"), 0);
}

#[test]
fn following_a_counted_series_splits_the_remaining_count_and_moves_future_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(5));
    change(
        &mut connection,
        &series,
        "20260324",
        "occurrence",
        day_event("Early", "2026-03-24", "2026-03-25"),
    )
    .unwrap();
    remove(&mut connection, &series, "20260326", "occurrence").unwrap();

    let outcome = change(
        &mut connection,
        &series,
        "20260325",
        "following",
        same_day("Tail", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(outcome.series_id, created);
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(exceptions(&connection, &created), ["20260326"]);
    assert_eq!(
        dated(&connection),
        [
            ("Standup".to_owned(), "2026-03-23".to_owned()),
            ("Early".to_owned(), "2026-03-24".to_owned()),
            ("Tail".to_owned(), "2026-03-25".to_owned()),
            ("Tail".to_owned(), "2026-03-27".to_owned()),
        ]
    );
}

#[test]
fn following_an_endless_series_keeps_every_occurrence_exactly_once() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    let before = starts(&window(&connection));

    let outcome = change(
        &mut connection,
        &series,
        "20260326",
        "following",
        same_day("Tail", "2026-03-26", "2026-03-27"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=DAILY;COUNT=3")
    );
    assert_eq!(rule(&connection, &created).as_deref(), Some("FREQ=DAILY"));
    assert_eq!(starts(&window(&connection)), before);
    assert_eq!(
        kind(change(
            &mut connection,
            &series,
            "20260326",
            "following",
            same_day("Again", "2026-03-26", "2026-03-27")
        )),
        MutationKind::Stale
    );
    assert_eq!(count(&connection, "event_series"), 2);
}

#[test]
fn following_keeps_until_and_weekday_alignment() {
    let mut connection = memory();
    let recurrence = json!({
        "frequency": "weekly", "interval": 2, "weekdays": ["monday", "friday"],
        "end": { "kind": "onDate", "date": "2026-05-15" },
    });
    let series = daily(&mut connection, recurrence);
    let before = starts(&window(&connection));

    let outcome = change(
        &mut connection,
        &series,
        "20260410",
        "following",
        same_day("Tail", "2026-04-10", "2026-04-11"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &series).as_deref(),
        Some("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;COUNT=3")
    );
    assert!(
        rule(&connection, &created)
            .unwrap()
            .ends_with("UNTIL=20260515")
    );
    assert_eq!(starts(&window(&connection)), before);
}

#[test]
fn following_at_the_first_occurrence_edits_the_series_and_at_the_last_keeps_one_occurrence() {
    let mut connection = memory();
    let first = daily(&mut connection, counted(3));

    let outcome = change(
        &mut connection,
        &first,
        "20260323",
        "following",
        same_day("All", "2026-03-23", "2026-03-24"),
    )
    .unwrap();

    assert_eq!(outcome.created_series_id, None);
    assert_eq!(count(&connection, "event_series"), 1);
    assert!(dated(&connection).iter().all(|item| item.0 == "All"));

    let outcome = change(
        &mut connection,
        &first,
        "20260325",
        "following",
        same_day("Last", "2026-03-25", "2026-03-26"),
    )
    .unwrap();

    let created = outcome.created_series_id.unwrap();
    assert_eq!(
        rule(&connection, &first).as_deref(),
        Some("FREQ=DAILY;COUNT=2")
    );
    assert_eq!(
        rule(&connection, &created).as_deref(),
        Some("FREQ=DAILY;COUNT=1")
    );
}

#[test]
fn a_following_edit_may_change_the_rule_but_must_not_orphan_exceptions_silently() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260327", "occurrence").unwrap();
    let every_other = json!({ "frequency": "daily", "interval": 2, "end": { "kind": "never" } });
    let request = update_request(
        &connection,
        &series,
        "20260326",
        "following",
        same_day("Tail", "2026-03-26", "2026-03-27"),
        json!({ "recurrence": every_other }),
    );

    assert_eq!(
        kind(series_edit_request::update(&mut connection, &request)),
        MutationKind::Orphaned
    );
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
}

#[test]
fn deleting_following_truncates_the_series_and_removes_only_future_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    remove(&mut connection, &series, "20260328", "occurrence").unwrap();

    let outcome = remove(&mut connection, &series, "20260326", "following").unwrap();

    assert_eq!(outcome.removed_exceptions, 1);
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
    assert_eq!(starts(&window(&connection)), ["2026-03-23", "2026-03-25"]);
    assert!(
        remove(&mut connection, &series, "20260323", "following")
            .unwrap()
            .deleted
    );
    assert_eq!(count(&connection, "event_series"), 0);
}

#[test]
fn a_split_across_a_daylight_saving_change_keeps_the_wall_clock_time() {
    let mut connection = memory();
    let request = series_request(json!({
        "recurrence": { "frequency": "weekly", "interval": 1, "end": { "kind": "never" } },
    }));
    let series = create(&mut connection, &request).unwrap().series_id;
    let before = starts(&query(
        &connection,
        "2026-03-23",
        "2026-05-01",
        "Europe/Prague",
    ));
    let event = json!({
        "title": "Later",
        "allDay": false,
        "startsAt": "2026-04-06T07:00:00.000Z",
        "endsAt": "2026-04-06T07:30:00.000Z",
    });
    let request = update_request(
        &connection,
        &series,
        "20260406T090000",
        "following",
        event,
        json!({ "timeZone": "Europe/Prague" }),
    );

    series_edit_request::update(&mut connection, &request).unwrap();

    assert_eq!(
        starts(&query(
            &connection,
            "2026-03-23",
            "2026-05-01",
            "Europe/Prague"
        )),
        before
    );
    assert_eq!(before[0], "2026-03-23T08:00:00.000Z");
    assert_eq!(before[1], "2026-03-30T07:00:00.000Z");
}

#[test]
fn a_failed_split_changes_nothing() {
    let mut connection = memory();
    let series = daily(&mut connection, never());

    let result = change(
        &mut connection,
        &series,
        "20260326",
        "following",
        same_day("  ", "2026-03-26", "2026-03-27"),
    );

    assert!(matches!(result, Err(Error::Invalid(_))));
    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(rule(&connection, &series).as_deref(), Some("FREQ=DAILY"));
}

#[test]
fn ordinary_event_commands_cannot_reach_series_or_exceptions() {
    let mut connection = memory();
    let series = daily(&mut connection, never());
    remove(&mut connection, &series, "20260324", "occurrence").unwrap();
    let input = serde_json::from_value(json!({
        "title": "Hijack", "startsAt": "2026-03-23T09:00:00.000Z", "endsAt": "2026-03-23T10:00:00.000Z",
    }))
    .unwrap();

    assert!(repository::update(&mut connection, &series, input).is_err());
    assert!(repository::delete(&mut connection, &series).is_err());
    assert!(repository::delete(&mut connection, &format!("{series}/20260324")).is_err());

    assert_eq!(count(&connection, "event_series"), 1);
    assert_eq!(exceptions(&connection, &series), ["20260324"]);
}

#[test]
fn the_local_recurrence_lifecycle_survives_a_restart() {
    let directory = TempDatabase::new();
    let database = directory.open();
    let series = database
        .with(|connection| Ok(daily(connection, never())))
        .unwrap();
    database
        .with(|connection| {
            change(
                connection,
                &series,
                "20260325",
                "occurrence",
                day_event("Moved", "2026-03-30", "2026-03-31"),
            )?;
            remove(connection, &series, "20260326", "occurrence")?;
            change(
                connection,
                &series,
                "20260328",
                "following",
                same_day("Tail", "2026-03-28", "2026-03-29"),
            )
        })
        .unwrap();
    drop(database);

    let restarted = directory.open();
    let (titles, series_rows) = restarted
        .with(|connection| Ok((dated(connection), count(connection, "event_series"))))
        .unwrap();

    assert_eq!(series_rows, 2);
    assert_eq!(titles.iter().filter(|item| item.0 == "Moved").count(), 1);
    assert!(
        titles
            .iter()
            .any(|item| item.0 == "Tail" && item.1 == "2026-03-28")
    );
    assert!(
        titles
            .iter()
            .all(|item| item.1 != "2026-03-26" && item.1 != "2026-03-25")
    );
    let remaining = restarted
        .with(|connection| remove(connection, &series, "20260323", "series"))
        .unwrap();
    assert!(remaining.deleted);
}

#[test]
fn a_repeated_identical_request_is_refused_and_never_duplicates_anything() {
    let mut connection = memory();
    let series = daily(&mut connection, counted(5));
    let split = || same_day("Tail", "2026-03-25", "2026-03-26");

    let first = change(&mut connection, &series, "20260325", "following", split()).unwrap();
    let after_split = (dated(&connection), count(&connection, "event_series"));

    assert_eq!(
        kind(change(
            &mut connection,
            &series,
            "20260325",
            "following",
            split()
        )),
        MutationKind::Stale
    );
    assert_eq!(
        kind(remove(&mut connection, &series, "20260325", "following")),
        MutationKind::Stale
    );
    assert_eq!(
        (dated(&connection), count(&connection, "event_series")),
        after_split
    );
    assert_eq!(count(&connection, "event_series"), 2);
    assert!(first.created_series_id.is_some());

    remove(&mut connection, &series, "20260323", "occurrence").unwrap();
    assert_eq!(
        kind(remove(&mut connection, &series, "20260323", "occurrence")),
        MutationKind::Stale
    );
}
