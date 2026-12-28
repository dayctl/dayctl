mod tail;
use tail::tail_rule;

use chrono::NaiveDateTime;
use rusqlite::{Connection, params};
use uuid::Uuid;

use super::series::{
    Series, SeriesException, SeriesInput, insert_exception, save, validate_details,
};
use super::series_mutation::{
    Edit, Outcome, effective_start, in_frame, keep_members, remove_series, shifted,
};
use crate::database::Result;
use crate::recurrence::{self, Recurrence, rule_instances_before, with_count};

const SINGLE_OCCURRENCE: &str = "FREQ=DAILY;COUNT=1";
const CANNOT_SPLIT: &str = "This repeat pattern cannot be split at this occurrence.";

struct Head {
    recurrence: Recurrence,
    before: u32,
}

pub(super) fn delete_following(
    connection: &Connection,
    series: &Series,
    position: NaiveDateTime,
) -> Result<Outcome> {
    let Some(head) = head(series, position)? else {
        return remove_series(connection, series);
    };
    let removed = truncate(connection, series, position, &head)?;
    Ok(Outcome {
        series_id: series.id.clone(),
        removed_exceptions: removed,
        ..Outcome::default()
    })
}

pub(super) fn edit_following(
    connection: &Connection,
    series: &Series,
    position: NaiveDateTime,
    edit: &Edit,
) -> Result<Outcome> {
    let Some(head) = head(series, position)? else {
        return super::series_mutation::edit_series_in_place(connection, series, position, edit);
    };
    let requested = in_frame(&series.schedule, &edit.requested)?;
    let delta = requested.position() - effective_start(series, position);
    let schedule = requested.at(position + delta);
    let rule = tail_rule(series, position, head.before, edit, &schedule)?;
    let rdates = shifted(&later(&series.recurrence.rdates, position), delta);
    let recurrence = Recurrence {
        rule: rule.or_else(|| rdates.is_empty().then(|| SINGLE_OCCURRENCE.to_owned())),
        rdates,
        exdates: shifted(&later(&series.recurrence.exdates, position), delta),
    };
    let recurrence = recurrence::validate(&schedule, &recurrence)?;
    let moved: Vec<SeriesException> = series
        .exceptions
        .iter()
        .filter(|item| item.position > position)
        .map(|item| SeriesException {
            position: item.position + delta,
            replacement: item.replacement.clone(),
        })
        .collect();
    let (kept, dropped) = keep_members(&schedule, &recurrence, moved, edit)?;
    truncate(connection, series, position, &head)?;
    let created = Uuid::new_v4().to_string();
    save(
        connection,
        &series.calendar_id,
        &created,
        &SeriesInput {
            details: validate_details(edit.details.clone())?,
            schedule,
            recurrence,
        },
    )?;
    for exception in &kept {
        insert_exception(connection, &created, &schedule, exception)?;
    }
    Ok(Outcome {
        series_id: created.clone(),
        created_series_id: Some(created),
        removed_exceptions: dropped,
        original_start: schedule.format_position(position + delta),
        ..Outcome::default()
    })
}

fn later(dates: &[NaiveDateTime], position: NaiveDateTime) -> Vec<NaiveDateTime> {
    dates
        .iter()
        .copied()
        .filter(|date| *date >= position)
        .collect()
}

fn head(series: &Series, position: NaiveDateTime) -> Result<Option<Head>> {
    let members = recurrence::positions(&series.schedule, &series.recurrence, position)?;
    if !members.iter().any(|member| *member < position) {
        return Ok(None);
    }
    let before = match &series.recurrence.rule {
        Some(rule) => rule_instances_before(&series.schedule, rule, position)?,
        None => 0,
    };
    let rule = match &series.recurrence.rule {
        Some(rule) if before > 0 => Some(with_count(rule, before)?),
        _ => None,
    };
    let rdates: Vec<_> = series
        .recurrence
        .rdates
        .iter()
        .copied()
        .filter(|date| *date < position)
        .collect();
    let exdates = series
        .recurrence
        .exdates
        .iter()
        .copied()
        .filter(|date| *date < position)
        .collect();
    let rule = rule.or_else(|| rdates.is_empty().then(|| SINGLE_OCCURRENCE.to_owned()));
    let recurrence = recurrence::validate(
        &series.schedule,
        &Recurrence {
            rule,
            rdates,
            exdates,
        },
    )?;
    Ok(Some(Head { recurrence, before }))
}

fn truncate(
    connection: &Connection,
    series: &Series,
    position: NaiveDateTime,
    head: &Head,
) -> Result<usize> {
    save(
        connection,
        &series.calendar_id,
        &series.id,
        &SeriesInput {
            details: series.details.clone(),
            schedule: series.schedule,
            recurrence: head.recurrence.clone(),
        },
    )?;
    Ok(connection.execute(
        "DELETE FROM event_exceptions WHERE series_id = ?1 AND position >= ?2",
        params![series.id, series.schedule.format_position(position)],
    )?)
}
