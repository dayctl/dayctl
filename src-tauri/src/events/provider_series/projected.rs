use super::super::model::EventInput;
use super::super::occurrence_queue;
use super::super::projection;
use super::super::repository::{self, SeriesEdit};
use super::super::requested::Requested;
use super::super::series_edit_request::UpdateRequest;
use super::super::series_mutation::{Outcome, Scope};
use super::{is_instance, outcome, unsupported};
use crate::database::{Error, Result};
use crate::providers::NewRecurrence;
use crate::recurrence::{RecurrenceConfig, Schedule, Zone};
use chrono::{DateTime, NaiveDate, NaiveDateTime, SecondsFormat};
use rusqlite::Connection;

pub(super) fn update_projected(
    connection: &mut Connection,
    request: &UpdateRequest,
) -> Result<Outcome> {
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

pub(super) fn occurrence_start(stored: &EventInput, request: &UpdateRequest) -> Result<String> {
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

pub(super) fn new_rules(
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

pub(super) fn content(request: &UpdateRequest) -> EventInput {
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

pub(super) fn local_day(requested: Requested) -> NaiveDate {
    match requested {
        Requested::AllDay { start, .. } => start,
        Requested::Timed { start, viewer, .. } => start.with_timezone(&viewer).date_naive(),
    }
}
