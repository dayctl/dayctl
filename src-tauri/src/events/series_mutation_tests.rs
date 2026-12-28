mod following;
mod occurrences;
mod series;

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
