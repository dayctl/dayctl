mod projected;
mod removal;
use projected::{content, local_day, new_rules, update_projected};
pub(super) use removal::delete;
use removal::scope;

use rusqlite::{Connection, OptionalExtension};

use super::model::EventInput;
use super::projection;
use super::repository::{self, SeriesEdit};
use super::requested::Requested;
use super::series_edit_request::UpdateRequest;
use super::series_mutation::{Outcome, refuse};
use super::series_request::{CreatedSeries, SeriesRequest};
use crate::database::{Error, MutationKind, Result};
use crate::providers::NewRecurrence;

pub(super) fn expands_series(connection: &Connection, calendar_id: &str) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1 AND source != 'local')",
            [calendar_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn is_provider_event(connection: &Connection, event_id: &str) -> Result<bool> {
    Ok(is_instance(connection, event_id)? || projection::is_projected(connection, event_id)?)
}

pub(super) fn is_instance(connection: &Connection, event_id: &str) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM external_event_links WHERE event_id = ?1
             AND json_extract(provider_payload, '$.recurringEventId') IS NOT NULL)",
            [event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn create(
    connection: &mut Connection,
    request: &SeriesRequest,
) -> Result<CreatedSeries> {
    let schedule = request.schedule()?;
    schedule.validate()?;
    let rule = request.recurrence.rule(&schedule)?;
    let event = repository::create_recurring(
        connection,
        EventInput {
            calendar_id: Some(request.calendar_id.clone()),
            title: request.title.clone(),
            all_day: request.all_day,
            starts_at: request.starts_at.clone(),
            ends_at: request.ends_at.clone(),
            location: request.location.clone(),
            description: request.description.clone(),
        },
        Some(NewRecurrence {
            rules: vec![format!("RRULE:{rule}")],
            time_zone: request.time_zone.clone(),
        }),
    )?;

    Ok(CreatedSeries {
        series_id: event.id,
        calendar_id: event.calendar_id,
    })
}

pub(super) fn update(connection: &mut Connection, request: &UpdateRequest) -> Result<Outcome> {
    if projection::is_projected(connection, &request.series_id)? {
        return update_projected(connection, request);
    }
    check_revision(connection, &request.series_id, &request.expected_revision)?;
    let event = &request.event;
    let series = scope(request.scope);
    let rules = match &request.recurrence {
        Some(_) if series.is_none() => {
            return Err(unsupported(
                "A single event cannot change how the series repeats.",
            ));
        }
        Some(recurrence) => Some(new_rules(connection, request, recurrence)?),
        None => None,
    };
    if series.is_some() {
        let previous = repository::find(connection, &request.series_id)?.content;
        let day = |all_day, starts_at: &str, ends_at: &str| {
            Requested::parse(all_day, starts_at, ends_at, &request.time_zone).map(local_day)
        };
        if event.all_day != previous.all_day
            || day(event.all_day, &event.starts_at, &event.ends_at)?
                != day(previous.all_day, &previous.starts_at, &previous.ends_at)?
        {
            return Err(unsupported(
                "Change the date for this event only. A series keeps its days.",
            ));
        }
    }
    repository::update_scoped(
        connection,
        &request.series_id,
        content(request),
        SeriesEdit {
            scope: series,
            rules,
            recurrence: None,
        },
    )?;
    Ok(outcome(
        &request.series_id,
        &request.original_start,
        &request.expected_revision,
        false,
    ))
}

pub(super) fn repeat(
    connection: &mut Connection,
    event_id: &str,
    request: &SeriesRequest,
) -> Result<CreatedSeries> {
    let current = repository::find(connection, event_id)?;
    if !expands_series(connection, &current.calendar_id)? || current.occurrence.is_some() {
        return Err(unsupported("This event cannot be made to repeat."));
    }
    let schedule = request.schedule()?;
    schedule.validate()?;
    let rule = request.recurrence.rule(&schedule)?;
    let event = repository::update_scoped(
        connection,
        event_id,
        EventInput {
            calendar_id: None,
            title: request.title.clone(),
            all_day: request.all_day,
            starts_at: request.starts_at.clone(),
            ends_at: request.ends_at.clone(),
            location: request.location.clone(),
            description: request.description.clone(),
        },
        SeriesEdit {
            recurrence: Some(NewRecurrence {
                rules: vec![format!("RRULE:{rule}")],
                time_zone: request.time_zone.clone(),
            }),
            ..SeriesEdit::default()
        },
    )?;
    Ok(CreatedSeries {
        series_id: event.id,
        calendar_id: event.calendar_id,
    })
}

fn unsupported(message: &'static str) -> Error {
    refuse(MutationKind::Unsupported, message)
}

fn check_revision(connection: &Connection, event_id: &str, expected: &str) -> Result<()> {
    let etag: Option<Option<String>> = connection
        .query_row(
            "SELECT etag FROM external_event_links WHERE event_id = ?1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?;
    match etag {
        None => Err(Error::NotFound),
        Some(etag) if etag.as_deref().unwrap_or_default() != expected => Err(refuse(
            MutationKind::Stale,
            "This event changed. Reload it and try again.",
        )),
        Some(_) => Ok(()),
    }
}

fn outcome(series_id: &str, original_start: &str, revision: &str, deleted: bool) -> Outcome {
    Outcome {
        series_id: series_id.to_owned(),
        original_start: original_start.to_owned(),
        revision: revision.to_owned(),
        deleted,
        ..Outcome::default()
    }
}
