use std::collections::BTreeSet;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

use chrono::{NaiveDateTime, TimeDelta};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

use super::requested::Requested;
use super::series::{
    Details, Override, Series, SeriesException, SeriesInput, insert_exception, save,
    validate_details,
};
use super::series_rows::load;
use super::series_split;
use super::validation::validate_id;
use crate::database::{Error, MutationKind, Result};
use crate::recurrence::{self, Limits, Recurrence, RecurrenceConfig, Schedule};

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Scope {
    Occurrence,
    Following,
    Series,
}

#[derive(Clone, Debug)]
pub struct Target {
    pub series_id: String,
    pub original_start: String,
    pub expected_revision: String,
}

#[derive(Clone, Debug)]
pub struct Edit {
    pub details: Details,
    pub requested: Requested,
    pub recurrence: Option<RecurrenceConfig>,
    pub binding: String,
    pub confirmation: Option<String>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub series_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_series_id: Option<String>,
    pub deleted: bool,
    pub removed_exceptions: usize,
    pub revision: String,
    pub original_start: String,
}

pub(super) fn refuse(kind: MutationKind, message: &'static str) -> Error {
    Error::Mutation(kind, message)
}

pub fn update(
    connection: &mut Connection,
    target: &Target,
    scope: Scope,
    edit: &Edit,
) -> Result<Outcome> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let (series, position) = open(&transaction, target)?;
    let outcome = match scope {
        Scope::Occurrence => edit_occurrence(&transaction, &series, position, edit)?,
        Scope::Series => edit_series_in_place(&transaction, &series, position, edit)?,
        Scope::Following => series_split::edit_following(&transaction, &series, position, edit)?,
    };
    let outcome = with_revision(&transaction, outcome)?;
    transaction.commit()?;
    Ok(outcome)
}

pub fn delete(connection: &mut Connection, target: &Target, scope: Scope) -> Result<Outcome> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let (series, position) = open(&transaction, target)?;
    let outcome = match scope {
        Scope::Occurrence => {
            let cancelled = SeriesException {
                position,
                replacement: None,
            };
            check_exception_capacity(&series, position)?;
            insert_exception(&transaction, &series.id, &series.schedule, &cancelled)?;
            unchanged(&series, position)
        }
        Scope::Series => remove_series(&transaction, &series)?,
        Scope::Following => series_split::delete_following(&transaction, &series, position)?,
    };
    let outcome = with_revision(&transaction, outcome)?;
    transaction.commit()?;
    Ok(outcome)
}

fn confirmation_token(binding: &str, dropped: &[SeriesException]) -> String {
    let mut hasher = DefaultHasher::new();
    binding.hash(&mut hasher);
    for item in dropped {
        item.position.hash(&mut hasher);
    }
    format!("{:016x}", hasher.finish())
}

fn with_revision(connection: &Connection, mut outcome: Outcome) -> Result<Outcome> {
    if !outcome.deleted {
        let revision: i64 = connection.query_row(
            "SELECT revision FROM event_series WHERE id = ?1",
            [&outcome.series_id],
            |row| row.get(0),
        )?;
        outcome.revision = revision.to_string();
    }
    Ok(outcome)
}

fn unchanged(series: &Series, position: NaiveDateTime) -> Outcome {
    Outcome {
        series_id: series.id.clone(),
        original_start: series.schedule.format_position(position),
        ..Outcome::default()
    }
}

pub(super) fn remove_series(connection: &Connection, series: &Series) -> Result<Outcome> {
    connection.execute("DELETE FROM event_series WHERE id = ?1", [&series.id])?;
    Ok(Outcome {
        series_id: series.id.clone(),
        deleted: true,
        removed_exceptions: series.exceptions.len(),
        ..Outcome::default()
    })
}

fn open(connection: &Connection, target: &Target) -> Result<(Series, NaiveDateTime)> {
    let invalid = || {
        refuse(
            MutationKind::InvalidOccurrence,
            "This is not a valid repeating event occurrence.",
        )
    };
    let stale = || {
        refuse(
            MutationKind::Stale,
            "This occurrence no longer exists. Refresh the calendar.",
        )
    };
    validate_id(&target.series_id).map_err(|_| invalid())?;
    let series = load(connection, &target.series_id).map_err(|error| match error {
        Error::NotFound => stale(),
        other => other,
    })?;
    ensure_writable(connection, &series.calendar_id)?;
    let expected: i64 = target.expected_revision.parse().map_err(|_| invalid())?;
    if series.revision != expected {
        return Err(refuse(
            MutationKind::Stale,
            "This repeating event changed. Refresh the calendar.",
        ));
    }
    let position = series
        .schedule
        .parse_position(&target.original_start)
        .map_err(|_| invalid())?;
    let cancelled = series
        .exceptions
        .iter()
        .any(|item| item.position == position && item.replacement.is_none());
    let known = recurrence::contains(
        &series.schedule,
        &series.recurrence,
        &BTreeSet::from([position]),
    )?;
    if cancelled || !known {
        return Err(stale());
    }
    Ok((series, position))
}

fn ensure_writable(connection: &Connection, calendar_id: &str) -> Result<()> {
    let calendar: Option<(String, String)> = connection
        .query_row(
            "SELECT source, access_level FROM calendars WHERE id = ?1",
            [calendar_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    match calendar {
        Some((source, _)) if source != "local" => Err(refuse(
            MutationKind::Unsupported,
            "Repeating events can only be changed in local calendars.",
        )),
        Some((_, level)) if matches!(level.as_str(), "owner" | "writer") => Ok(()),
        _ => Err(refuse(
            MutationKind::Permission,
            "This calendar does not allow changes.",
        )),
    }
}

fn check_exception_capacity(series: &Series, position: NaiveDateTime) -> Result<()> {
    let known = series
        .exceptions
        .iter()
        .any(|item| item.position == position);
    if !known && series.exceptions.len() >= Limits::default().max_dates {
        return Err(Error::Invalid("The series has too many exceptions."));
    }
    Ok(())
}

pub(super) fn in_frame(frame: &Schedule, requested: &Requested) -> Result<Schedule> {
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

pub(super) fn effective_start(series: &Series, position: NaiveDateTime) -> NaiveDateTime {
    series
        .exceptions
        .iter()
        .find(|item| item.position == position)
        .and_then(|item| item.replacement.as_ref())
        .map_or(position, |item| item.schedule.position())
}

pub(super) fn current_config(series: &Series) -> Option<RecurrenceConfig> {
    let rule = series.recurrence.rule.as_deref()?;
    (series.recurrence.rdates.is_empty() && series.recurrence.exdates.is_empty())
        .then(|| RecurrenceConfig::from_rule(rule, &series.schedule))
        .flatten()
}

fn edit_occurrence(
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

pub(super) fn edit_series_in_place(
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

pub(super) fn shifted(dates: &[NaiveDateTime], delta: TimeDelta) -> Vec<NaiveDateTime> {
    dates.iter().map(|date| *date + delta).collect()
}

pub(super) fn keep_members(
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
