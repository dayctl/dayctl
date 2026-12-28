use super::super::requested::Requested;
use super::super::series::{
    Override, Series, SeriesException, SeriesInput, insert_exception, save, validate_details,
};
use super::model::{Edit, Outcome};
use super::{check_exception_capacity, confirmation_token, refuse, unchanged};
use crate::database::{Error, MutationKind, Result};
use crate::recurrence::{self, Recurrence, RecurrenceConfig, Schedule};
use chrono::{NaiveDateTime, TimeDelta};
use rusqlite::Connection;

pub(super) fn edit_occurrence(
    connection: &Connection,
    series: &Series,
    position: NaiveDateTime,
    edit: &Edit,
) -> Result<Outcome> {
    if edit.recurrence.is_some() && edit.recurrence != current_config(series) {
        return Err(refuse(
            MutationKind::Unsupported,
            "Changing the repeat pattern needs all events or this and following events.",
        ));
    }
    check_exception_capacity(series, position)?;
    let exception = SeriesException {
        position,
        replacement: Some(Override {
            details: edit.details.clone(),
            schedule: in_frame(&series.schedule, &edit.requested)?,
        }),
    };
    insert_exception(connection, &series.id, &series.schedule, &exception)?;
    Ok(unchanged(series, position))
}

pub fn edit_series_in_place(
    connection: &Connection,
    series: &Series,
    position: NaiveDateTime,
    edit: &Edit,
) -> Result<Outcome> {
    let requested = in_frame(&series.schedule, &edit.requested)?;
    let delta = requested.position() - effective_start(series, position);
    let schedule = requested.at(series.schedule.position() + delta);
    let rule = match &edit.recurrence {
        Some(config) => Some(config.rule(&schedule)?),
        None => series.recurrence.rule.clone(),
    };
    let recurrence = recurrence::validate(
        &schedule,
        &Recurrence {
            rule,
            rdates: shifted(&series.recurrence.rdates, delta),
            exdates: shifted(&series.recurrence.exdates, delta),
        },
    )?;
    let moved: Vec<SeriesException> = series
        .exceptions
        .iter()
        .map(|item| SeriesException {
            position: item.position + delta,
            replacement: item.replacement.clone(),
        })
        .collect();
    let (kept, dropped) = keep_members(&schedule, &recurrence, moved, edit)?;
    save(
        connection,
        &series.calendar_id,
        &series.id,
        &SeriesInput {
            details: validate_details(edit.details.clone())?,
            schedule,
            recurrence,
        },
    )?;
    connection.execute(
        "DELETE FROM event_exceptions WHERE series_id = ?1",
        [&series.id],
    )?;
    for exception in &kept {
        insert_exception(connection, &series.id, &schedule, exception)?;
    }
    Ok(Outcome {
        removed_exceptions: dropped,
        original_start: schedule.format_position(position + delta),
        ..unchanged(series, position)
    })
}

pub fn shifted(dates: &[NaiveDateTime], delta: TimeDelta) -> Vec<NaiveDateTime> {
    dates.iter().map(|date| *date + delta).collect()
}

pub fn keep_members(
    schedule: &Schedule,
    recurrence: &Recurrence,
    exceptions: Vec<SeriesException>,
    edit: &Edit,
) -> Result<(Vec<SeriesException>, usize)> {
    let Some(horizon) = exceptions.iter().map(|item| item.position).max() else {
        return Ok((exceptions, 0));
    };
    let members = recurrence::positions(schedule, recurrence, horizon)?;
    let (kept, dropped): (Vec<_>, Vec<_>) = exceptions
        .into_iter()
        .partition(|item| members.contains(&item.position));
    if !dropped.is_empty() {
        let token = confirmation_token(&edit.binding, &dropped);
        if edit.confirmation.as_deref() != Some(token.as_str()) {
            return Err(Error::Confirmation(token));
        }
    }
    Ok((kept, dropped.len()))
}

pub fn in_frame(frame: &Schedule, requested: &Requested) -> Result<Schedule> {
    match (frame, requested) {
        (Schedule::AllDay { .. }, Requested::AllDay { start, days }) => Ok(Schedule::AllDay {
            start: *start,
            days: *days,
        }),
        (
            Schedule::Timed { zone, .. },
            Requested::Timed {
                start,
                seconds,
                viewer,
            },
        ) => Ok(Schedule::Timed {
            start: zone.local(*start, *viewer),
            zone: *zone,
            seconds: *seconds,
        }),
        _ => Err(refuse(
            MutationKind::Unsupported,
            "Repeating events cannot switch between all-day and timed yet.",
        )),
    }
}

pub fn effective_start(series: &Series, position: NaiveDateTime) -> NaiveDateTime {
    series
        .exceptions
        .iter()
        .find(|item| item.position == position)
        .and_then(|item| item.replacement.as_ref())
        .map_or(position, |item| item.schedule.position())
}

pub fn current_config(series: &Series) -> Option<RecurrenceConfig> {
    let rule = series.recurrence.rule.as_deref()?;
    (series.recurrence.rdates.is_empty() && series.recurrence.exdates.is_empty())
        .then(|| RecurrenceConfig::from_rule(rule, &series.schedule))
        .flatten()
}
