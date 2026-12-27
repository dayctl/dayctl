use rusqlite::Connection;

use super::provider_series;
use super::series_edit_request::{self, UpdateRequest};
use super::series_mutation::{Outcome, Scope, refuse};
use super::series_request::{self, CreatedSeries, SeriesRequest};
use super::{model::Event, model::EventInput, repository};
use crate::database::{Error, MutationKind, Result};
use crate::reminders::store;

pub fn create(
    connection: &mut Connection,
    input: EventInput,
    reminders: Option<Vec<i32>>,
) -> Result<Event> {
    let reminders = reminders.map(store::checked).transpose()?;
    let mut event = repository::create(connection, input)?;

    if let Some(minutes) = reminders {
        store::set_event(connection, &event.id, &minutes)?;
    }
    store::attach(connection, &mut event)?;
    Ok(event)
}

pub fn update(
    connection: &mut Connection,
    id: &str,
    input: EventInput,
    reminders: Option<Vec<i32>>,
    reminders_only: bool,
) -> Result<Event> {
    let reminders = reminders.map(store::checked).transpose()?;
    let mut event = if reminders_only {
        repository::find(connection, id)?
    } else {
        repository::update(connection, id, input)?
    };

    if let Some(minutes) = reminders {
        store::set_event(connection, id, &minutes)?;
    }
    store::attach(connection, &mut event)?;
    Ok(event)
}

pub fn create_series(
    connection: &mut Connection,
    request: &SeriesRequest,
    reminders: Option<Vec<i32>>,
) -> Result<CreatedSeries> {
    let reminders = reminders.map(store::checked).transpose()?;
    let created = series_request::create(connection, request)?;

    if let Some(minutes) = reminders {
        store::set_series(connection, &created.series_id, &minutes)?;
    }
    Ok(created)
}

pub fn repeat(
    connection: &mut Connection,
    id: &str,
    request: &SeriesRequest,
    reminders: Option<Vec<i32>>,
) -> Result<CreatedSeries> {
    let reminders = reminders.map(store::checked).transpose()?;
    let created = series_request::repeat(connection, id, request)?;

    match reminders {
        Some(minutes) => store::set_series(connection, &created.series_id, &minutes)?,
        None => store::repeat(connection, id)?,
    }
    Ok(created)
}

pub fn update_series(
    connection: &mut Connection,
    request: &UpdateRequest,
    reminders: Option<Vec<i32>>,
    reminders_only: bool,
) -> Result<Outcome> {
    let reminders = reminders.map(store::checked).transpose()?;
    let provider = provider_series::is_provider_event(connection, &request.series_id)?;
    let following = request.scope == Scope::Following;

    if reminders_only && following && provider {
        return Err(refuse(
            MutationKind::Unsupported,
            "Change these reminders for this event only or for all events.",
        ));
    }
    let outcome = if reminders_only && !following {
        unchanged(connection, request)?
    } else {
        series_edit_request::update(connection, request)?
    };
    let target = &outcome.series_id;

    if !provider && request.scope != Scope::Occurrence {
        store::follow_series(
            connection,
            &request.series_id,
            target,
            &request.original_start,
            &outcome.original_start,
        )?;
    } else if provider && following {
        store::follow_provider_split(connection, target)?;
    }

    match reminders {
        Some(minutes) if request.scope == Scope::Occurrence => {
            store::set_occurrence(connection, target, &outcome.original_start, &minutes)?;
        }
        Some(minutes) => store::set_series(connection, target, &minutes)?,
        None => {}
    }
    Ok(outcome)
}

fn unchanged(connection: &Connection, request: &UpdateRequest) -> Result<Outcome> {
    let known: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM events WHERE id = ?1 AND deleted_at IS NULL)
         OR EXISTS(SELECT 1 FROM event_series WHERE id = ?1)",
        [&request.series_id],
        |row| row.get(0),
    )?;

    if !known {
        return Err(Error::NotFound);
    }
    Ok(Outcome {
        series_id: request.series_id.clone(),
        original_start: request.original_start.clone(),
        revision: request.expected_revision.clone(),
        ..Outcome::default()
    })
}
