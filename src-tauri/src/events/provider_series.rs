use chrono::{DateTime, NaiveDate, NaiveDateTime, SecondsFormat};
use rusqlite::{Connection, OptionalExtension};

use super::model::EventInput;
use super::occurrence_queue;
use super::projection;
use super::repository::{self, SeriesEdit};
use super::requested::Requested;
use super::series_edit_request::{DeleteRequest, UpdateRequest};
use super::series_mutation::{Outcome, Scope, refuse};
use super::series_request::{CreatedSeries, SeriesRequest};
use crate::database::{Error, MutationKind, Result};
use crate::providers::{NewRecurrence, SeriesScope};
use crate::recurrence::{RecurrenceConfig, Schedule, Zone};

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

fn update_projected(connection: &mut Connection, request: &UpdateRequest) -> Result<Outcome> {
    let instance = is_instance(connection, &request.series_id)?;
    if matches!(request.scope, Scope::Occurrence) && !instance {
        if request.recurrence.is_some() {
            return Err(unsupported(
                "A single event cannot change how the series repeats.",
            ));
        }
        occurrence_queue::queue(
            connection,
            &request.series_id,
            &request.original_start,
            Some(content(request)),
        )?;
        return Ok(outcome(
            &request.series_id,
            &request.original_start,
            &request.expected_revision,
            false,
        ));
    }
    if !matches!(request.scope, Scope::Series) || instance {
        return Err(unsupported(
            "Wait until the server has this series, or change all events.",
        ));
    }
    if occurrence_queue::waiting(connection, &request.series_id)? {
        return Err(unsupported(
            "Changes to single events are waiting. Change all events once the server has the series.",
        ));
    }
    let stored = repository::find(connection, &request.series_id)?.content;
    let event = &request.event;
    let mut input = content(request);
    if event.all_day {
        if !event.starts_at.eq(&request.event.starts_at) || stored.all_day != event.all_day {
            return Err(unsupported("A series keeps its days."));
        }
        input.starts_at = stored.starts_at.clone();
        input.ends_at = stored.ends_at.clone();
    } else {
        let occurrence = occurrence_start(&stored, request)?;
        (input.starts_at, input.ends_at) = projection::shifted(
            &stored.starts_at,
            &occurrence,
            (&event.starts_at, &event.ends_at),
        )
        .ok_or_else(|| unsupported("This series cannot be changed yet."))?;
    }
    let recurrence = request
        .recurrence
        .as_ref()
        .map(|recurrence| {
            let schedule = Requested::parse(
                input.all_day,
                &input.starts_at,
                &input.ends_at,
                &request.time_zone,
            )?
            .schedule();
            Ok::<_, Error>(NewRecurrence {
                rules: vec![format!("RRULE:{}", recurrence.rule(&schedule)?)],
                time_zone: request.time_zone.clone(),
            })
        })
        .transpose()?;
    repository::update_scoped(
        connection,
        &request.series_id,
        input,
        SeriesEdit {
            recurrence,
            ..SeriesEdit::default()
        },
    )?;
    Ok(outcome(
        &request.series_id,
        &request.original_start,
        &request.expected_revision,
        false,
    ))
}

fn occurrence_start(stored: &EventInput, request: &UpdateRequest) -> Result<String> {
    let invalid = || Error::Invalid("Invalid occurrence position.");
    let first = DateTime::parse_from_rfc3339(&stored.starts_at).map_err(|_| invalid())?;
    let Requested::Timed { viewer, .. } = Requested::parse(
        false,
        &stored.starts_at,
        &stored.ends_at,
        &request.time_zone,
    )?
    else {
        return Err(invalid());
    };
    let position = NaiveDateTime::parse_from_str(&request.original_start, "%Y%m%dT%H%M%S")
        .map_err(|_| invalid())?;
    let time = first.with_timezone(&viewer).time();
    let local = position.date().and_time(time);
    Ok(Zone::Named(viewer)
        .instant(local, viewer)
        .to_rfc3339_opts(SecondsFormat::Millis, true))
}

fn new_rules(
    connection: &Connection,
    request: &UpdateRequest,
    recurrence: &RecurrenceConfig,
) -> Result<Vec<String>> {
    let (calendar_id, master_id): (String, String) = connection.query_row(
        "SELECT calendar_id, json_extract(provider_payload, '$.recurringEventId')
         FROM external_event_links WHERE event_id = ?1",
        [&request.series_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let master = projection::master(connection, &calendar_id, &master_id)?
        .filter(|master| master.config.is_some())
        .ok_or_else(|| {
            unsupported("This repeat pattern can only be changed in another calendar app.")
        })?;
    let event = &request.event;
    let edited = Requested::parse(
        event.all_day,
        &event.starts_at,
        &event.ends_at,
        &master.time_zone,
    )?
    .schedule();

    let start = match (request.scope, edited, master.schedule) {
        (
            Scope::Series,
            Schedule::Timed {
                start,
                zone,
                seconds,
            },
            Schedule::Timed { start: first, .. },
        ) => Schedule::Timed {
            start: first.date().and_time(start.time()),
            zone,
            seconds,
        },
        (Scope::Series, Schedule::AllDay { days, .. }, Schedule::AllDay { start, .. }) => {
            Schedule::AllDay { start, days }
        }
        (_, edited, _) => edited,
    };
    Ok(vec![format!("RRULE:{}", recurrence.rule(&start)?)])
}

fn content(request: &UpdateRequest) -> EventInput {
    let event = &request.event;
    EventInput {
        calendar_id: None,
        title: event.title.clone(),
        all_day: event.all_day,
        starts_at: event.starts_at.clone(),
        ends_at: event.ends_at.clone(),
        location: event.location.clone(),
        description: event.description.clone(),
    }
}

fn local_day(requested: Requested) -> NaiveDate {
    match requested {
        Requested::AllDay { start, .. } => start,
        Requested::Timed { start, viewer, .. } => start.with_timezone(&viewer).date_naive(),
    }
}

fn unsupported(message: &'static str) -> Error {
    refuse(MutationKind::Unsupported, message)
}

pub(super) fn delete(connection: &mut Connection, request: &DeleteRequest) -> Result<Outcome> {
    let mut series = scope(request.scope);
    if projection::is_projected(connection, &request.series_id)? {
        let instance = is_instance(connection, &request.series_id)?;
        if matches!(request.scope, Scope::Occurrence) && !instance {
            occurrence_queue::queue(
                connection,
                &request.series_id,
                &request.original_start,
                None,
            )?;
            return Ok(outcome(
                &request.series_id,
                &request.original_start,
                &request.expected_revision,
                true,
            ));
        }
        if !matches!(request.scope, Scope::Series) || instance {
            return Err(unsupported(
                "Wait until the server has this series, or delete all events.",
            ));
        }
        series = None;
    } else {
        check_revision(connection, &request.series_id, &request.expected_revision)?;
    }
    repository::delete_scoped(connection, &request.series_id, series)?;
    Ok(outcome(
        &request.series_id,
        &request.original_start,
        &request.expected_revision,
        true,
    ))
}

fn scope(scope: Scope) -> Option<SeriesScope> {
    match scope {
        Scope::Occurrence => None,
        Scope::Following => Some(SeriesScope::Following),
        Scope::Series => Some(SeriesScope::Series),
    }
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
