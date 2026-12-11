use std::collections::BTreeSet;

use chrono::{NaiveDateTime, TimeDelta};

use super::model::{Error, Exception, Limits, Occurrence, Recurrence, Result};
use super::rule::{self, INVALID, Until};
use super::time::{Schedule, Window, Zone};

const OFFSET_SLACK: TimeDelta = TimeDelta::days(2);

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

pub(super) fn members(
    schedule: &Schedule,
    recurrence: &Recurrence,
    horizon: NaiveDateTime,
    limits: &Limits,
    keep: impl Fn(NaiveDateTime) -> bool,
) -> Result<BTreeSet<NaiveDateTime>> {
    let mut found = BTreeSet::new();
    let start = schedule.position();
    match &recurrence.rule {
        Some(text) => rule_positions(text, schedule, horizon, limits, &keep, &mut found)?,
        None if keep(start) => {
            found.insert(start);
        }
        None => (),
    }
    found.extend(recurrence.rdates.iter().copied().filter(|date| keep(*date)));
    for removed in &recurrence.exdates {
        found.remove(removed);
    }
    Ok(found)
}

pub(super) fn rule_positions(
    text: &str,
    schedule: &Schedule,
    horizon: NaiveDateTime,
    limits: &Limits,
    keep: impl Fn(NaiveDateTime) -> bool,
    found: &mut BTreeSet<NaiveDateTime>,
) -> Result<()> {
    let parsed = rule::parse(&rule::canonical(text)?, schedule)?;
    let start = schedule.position();
    if (horizon - start).num_days() / parsed.period_days? > limits.max_periods {
        return Err(Error::Limit("The recurrence is too expensive to expand."));
    }
    let set = parsed
        .rule
        .build(rule::civil(start))
        .map_err(|_| INVALID)?
        .limit();
    let mut synchronized = false;
    let mut counted = 0;
    for candidate in &set {
        let local = candidate.naive_utc();
        if !synchronized && local != start {
            break;
        }
        synchronized = true;
        if local > horizon {
            break;
        }
        let wanted = keep(local);
        if let Schedule::Timed { zone, .. } = schedule
            && (wanted || parsed.count.is_some())
            && local != start
            && !zone.exists(local)
        {
            continue;
        }
        let past_until = match (parsed.until, schedule) {
            (Some(Until::Local(until)), _) => local > until,
            (Some(Until::Instant(until)), Schedule::Timed { zone, .. }) => {
                local + OFFSET_SLACK > until.naive_utc()
                    && zone.instant(local, chrono_tz::UTC) > until
            }
            _ => false,
        };
        if past_until {
            break;
        }
        if wanted {
            found.insert(local);
        }
        counted += 1;
        if parsed.count == Some(counted) {
            break;
        }
    }
    if !synchronized {
        return Err(Error::Invalid("The series start does not match its rule."));
    }
    Ok(())
}

fn repeats_instant(
    schedule: &Schedule,
    found: &BTreeSet<NaiveDateTime>,
    position: NaiveDateTime,
) -> bool {
    let Schedule::Timed {
        zone: zone @ Zone::Named(_),
        ..
    } = schedule
    else {
        return false;
    };
    !zone.exists(position)
        && found.contains(&zone.local(zone.instant(position, chrono_tz::UTC), chrono_tz::UTC))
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
