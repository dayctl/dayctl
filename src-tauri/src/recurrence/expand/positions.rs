use super::super::model::{Error, Limits, Recurrence, Result};
use super::super::rule::{self, INVALID, Until};
use super::super::time::{Schedule, Zone};
use chrono::{NaiveDateTime, TimeDelta};
use std::collections::BTreeSet;

pub fn members(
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

pub fn rule_positions(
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

pub(super) fn repeats_instant(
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

pub(super) const OFFSET_SLACK: TimeDelta = TimeDelta::days(2);
