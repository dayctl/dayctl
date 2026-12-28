mod positions;
use positions::{OFFSET_SLACK, repeats_instant};
pub(super) use positions::{members, rule_positions};

use std::collections::BTreeSet;

use chrono::NaiveDateTime;

use super::model::{Error, Exception, Limits, Occurrence, Recurrence, Result};
use super::rule::{self};
use super::time::{Schedule, Window};

pub fn validate(schedule: &Schedule, recurrence: &Recurrence) -> Result<Recurrence> {
    let limits = Limits::default();
    check_input(schedule, recurrence, &limits)?;
    let mut valid = recurrence.clone();
    for dates in [&mut valid.rdates, &mut valid.exdates] {
        dates.sort_unstable();
        dates.dedup();
    }
    if let Some(text) = &mut valid.rule {
        *text = rule::canonical(text)?;
        if rule::parse(text, schedule)?.period_days.is_ok() {
            rule_positions(
                text,
                schedule,
                schedule.position(),
                &limits,
                |_| false,
                &mut BTreeSet::new(),
            )?;
        }
    } else if valid.rdates.is_empty() {
        return Err(Error::Invalid("A series needs a rule or additional dates."));
    }
    Ok(valid)
}

pub fn expand(
    schedule: &Schedule,
    recurrence: &Recurrence,
    exceptions: &[Exception],
    window: &Window,
    limits: &Limits,
) -> Result<Vec<Occurrence>> {
    let limits = limits.clamped();
    window.validate(&limits)?;
    check_input(schedule, recurrence, &limits)?;
    if exceptions.len() > limits.max_dates {
        return Err(Error::Limit("The series has too many exceptions."));
    }
    for replacement in exceptions.iter().filter_map(|item| item.replacement) {
        replacement.validate()?;
    }
    let overridden: BTreeSet<_> = exceptions.iter().map(|item| item.position).collect();
    if overridden.len() != exceptions.len() {
        return Err(Error::Invalid("Duplicate exception positions."));
    }

    let (first, last) = match schedule {
        Schedule::AllDay { .. } => {
            let (first, end) = window.dates();
            (
                first.and_time(Default::default()),
                end.and_time(Default::default()),
            )
        }
        Schedule::Timed { zone, .. } => (
            zone.local(window.start, window.viewer),
            zone.local(window.end, window.viewer),
        ),
    };
    let span = first - schedule.duration() - OFFSET_SLACK..=last + OFFSET_SLACK;
    let horizon = overridden
        .last()
        .map_or(*span.end(), |position| *span.end().max(position));
    let found = members(schedule, recurrence, horizon, &limits, |position| {
        span.contains(&position) || overridden.contains(&position)
    })?;
    if !overridden.is_subset(&found) {
        return Err(Error::Invalid(
            "An exception does not belong to its series.",
        ));
    }

    let generated = found
        .difference(&overridden)
        .filter(|position| !repeats_instant(schedule, &found, **position))
        .map(|&position| Occurrence {
            position,
            schedule: schedule.at(position),
            modified: false,
        });
    let modified = exceptions.iter().filter_map(|exception| {
        exception.replacement.map(|replacement| Occurrence {
            position: exception.position,
            schedule: replacement,
            modified: true,
        })
    });
    let mut occurrences: Vec<Occurrence> = generated
        .chain(modified)
        .filter(|occurrence| occurrence.schedule.intersects(window))
        .collect();
    if occurrences.len() > usize::from(limits.max_occurrences) {
        return Err(Error::Limit("Too many occurrences in the requested range."));
    }
    occurrences.sort_by_key(|item| (item.schedule.bounds(window.viewer).0, item.position));
    Ok(occurrences)
}

pub fn contains(
    schedule: &Schedule,
    recurrence: &Recurrence,
    positions: &BTreeSet<NaiveDateTime>,
) -> Result<bool> {
    let limits = Limits::default();
    check_input(schedule, recurrence, &limits)?;
    let Some(&horizon) = positions.last() else {
        return Ok(true);
    };
    let found = members(schedule, recurrence, horizon, &limits, |item| {
        positions.contains(&item)
    })?;
    Ok(positions.is_subset(&found))
}

pub(super) fn check_input(
    schedule: &Schedule,
    recurrence: &Recurrence,
    limits: &Limits,
) -> Result<()> {
    schedule.validate()?;
    for dates in [&recurrence.rdates, &recurrence.exdates] {
        if dates.len() > limits.max_dates {
            return Err(Error::Limit("The series has too many dates."));
        }
        for &date in dates {
            let occurrence = schedule.at(date);
            occurrence.validate()?;
            if occurrence.position() != date {
                return Err(Error::Invalid("Invalid recurrence date."));
            }
        }
    }
    Ok(())
}
