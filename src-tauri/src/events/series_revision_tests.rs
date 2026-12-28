mod revisions;
mod splits;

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
