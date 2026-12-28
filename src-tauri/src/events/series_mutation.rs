mod editing;
mod model;
use editing::edit_occurrence;
pub(super) use editing::{
    current_config, edit_series_in_place, effective_start, in_frame, keep_members, shifted,
};
pub use model::{Edit, Outcome, Scope, Target};

use std::collections::BTreeSet;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

use chrono::NaiveDateTime;
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};

use super::series::{Series, SeriesException, insert_exception};
use super::series_rows::load;
use super::series_split;
use super::validation::validate_id;
use crate::database::{Error, MutationKind, Result};
use crate::recurrence::{self, Limits};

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
