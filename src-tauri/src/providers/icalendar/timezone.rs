use chrono::{DateTime, Datelike, NaiveDate, NaiveDateTime, Offset, TimeDelta, TimeZone, Utc};
use chrono_tz::Tz;
use ical_wire::{
    component::vtimezone::VTIMEZONE,
    recur::IcalRecurDateTime,
    tree::cst::{IcalCst, IcalItem},
    tz::{IcalTz, IcalTzOffset},
};

use super::{CodecError, property};
use crate::recurrence::Zone;

const MAX_OBSERVANCES: usize = 8;
const MAX_ONSETS: usize = 2048;

pub(super) enum EventZone {
    Standard(Zone),
    Embedded(Box<IcalTz>),
}

impl EventZone {
    pub(super) fn local(&self, instant: DateTime<Utc>) -> Result<NaiveDateTime, CodecError> {
        let local = match self {
            Self::Standard(Zone::Utc) => instant.naive_utc(),
            Self::Standard(Zone::Named(zone)) => instant.with_timezone(zone).naive_local(),
            Self::Embedded(zone) => {
                let mut offsets: Vec<_> = zone
                    .observances
                    .iter()
                    .flat_map(|item| [item.from, item.to])
                    .collect();

                offsets.sort_unstable();
                offsets.dedup();

                for offset in offsets {
                    let Some(local) = instant
                        .naive_utc()
                        .checked_add_signed(TimeDelta::seconds(i64::from(offset)))
                    else {
                        continue;
                    };

                    if self.instant(local)? != instant {
                        continue;
                    }

                    let civil = IcalRecurDateTime::from_seconds(local.and_utc().timestamp());

                    if !matches!(zone.resolve(civil), IcalTzOffset::Gap { .. }) {
                        return Ok(local);
                    }
                }

                return Err(CodecError::UnsupportedEvent);
            }
            _ => return Err(CodecError::UnsupportedEvent),
        };

        if self.instant(local)? != instant {
            return Err(CodecError::UnsupportedEvent);
        }

        Ok(local)
    }

    pub(super) fn resolve(calendar: &IcalCst<'_>, tzid: &str) -> Result<Self, CodecError> {
        let mut definition = None;

        for timezone in calendar.components::<VTIMEZONE>() {
            let id = property(timezone, "TZID")?.ok_or(CodecError::InvalidResource)?;

            if id.raw_value_str() == tzid && definition.replace(timezone).is_some() {
                return Err(CodecError::InvalidResource);
            }
        }

        let Some(definition) = definition else {
            return Zone::named(tzid)
                .map(Self::Standard)
                .map_err(|_| CodecError::UnsupportedEvent);
        };

        let zone =
            IcalTz::of_calendar(&calendar.decode(), tzid).ok_or(CodecError::InvalidResource)?;

        let components = definition
            .items
            .iter()
            .filter(|item| matches!(item, IcalItem::Component(_)))
            .count();

        if components == 0 || components > MAX_OBSERVANCES || zone.observances.len() != components {
            return Err(CodecError::InvalidResource);
        }

        Ok(Self::Embedded(Box::new(zone)))
    }

    pub(super) fn instant(&self, local: NaiveDateTime) -> Result<DateTime<Utc>, CodecError> {
        let Self::Embedded(zone) = self else {
            return match self {
                Self::Standard(zone) => Ok(zone.instant(local, chrono_tz::UTC)),
                _ => unreachable!(),
            };
        };

        let civil = IcalRecurDateTime::from_seconds(local.and_utc().timestamp());

        if !(1900..=2199).contains(&civil.year) {
            return Err(CodecError::UnsupportedEvent);
        }

        let mut count = 0;

        for observance in &zone.observances {
            let mut onsets = observance.walk().peekable();

            if onsets.peek().is_none() {
                return Err(CodecError::InvalidResource);
            }

            count += onsets
                .take(MAX_ONSETS + 1)
                .take_while(|onset| onset.year <= civil.year)
                .count();

            if count > MAX_ONSETS {
                return Err(CodecError::UnsupportedEvent);
            }
        }

        let instant = zone.resolve(civil).literal_instant(civil);

        if zone.until.is_some_and(|until| instant >= until) {
            return Err(CodecError::UnsupportedEvent);
        }

        DateTime::from_timestamp(instant, 0).ok_or(CodecError::InvalidEvent)
    }
}

type Rule = (String, i32, i32);

pub(super) fn definition(zone: Tz, year: i32) -> Option<Result<IcalCst<'static>, CodecError>> {
    let rules = transitions(zone, year);
    let pattern = |rules: &[Rule]| {
        rules
            .iter()
            .map(|(rule, from, to)| {
                let (yearly, start) = rule.split_once('|').unwrap_or_default();
                let time = start.get(4..).unwrap_or_default();
                (format!("{yearly}{time}"), *from, *to)
            })
            .collect::<Vec<_>>()
    };
    if (year + 1..year + 6).any(|next| pattern(&transitions(zone, next)) != pattern(&rules)) {
        return None;
    }

    Some(component(zone, year, &rules))
}

fn offset(zone: Tz, instant: NaiveDateTime) -> i32 {
    zone.offset_from_utc_datetime(&instant)
        .fix()
        .local_minus_utc()
}

fn transitions(zone: Tz, year: i32) -> Vec<Rule> {
    let mut found = Vec::new();
    let Some(mut at) = NaiveDate::from_ymd_opt(year, 1, 1).and_then(|day| day.and_hms_opt(0, 0, 0))
    else {
        return found;
    };

    while at.year() == year {
        let next = at + TimeDelta::minutes(15);
        let (from, to) = (offset(zone, at), offset(zone, next));
        if from != to {
            let local = next + TimeDelta::seconds(from.into());
            let week = if (local + TimeDelta::days(7)).month() == local.month() {
                i64::from(local.day0() / 7 + 1)
            } else {
                -1
            };
            let day = local.weekday().to_string()[..2].to_ascii_uppercase();
            let rule = format!(
                "FREQ=YEARLY;BYMONTH={};BYDAY={week}{day}|{}",
                local.month(),
                local.format("%m%dT%H%M%S")
            );
            found.push((rule, from, to));
        }
        at = next;
    }

    found
}

fn utc_offset(seconds: i32) -> String {
    let sign = if seconds < 0 { '-' } else { '+' };
    let minutes = seconds.unsigned_abs() / 60;

    format!("{sign}{:02}{:02}", minutes / 60, minutes % 60)
}

fn component(zone: Tz, year: i32, rules: &[Rule]) -> Result<IcalCst<'static>, CodecError> {
    let push = |target: &mut IcalCst<'static>, line: String| {
        target
            .push_raw(&line)
            .map(|_| ())
            .map_err(|_| CodecError::InvalidEvent)
    };
    let observance = |name: &'static str, start: String, from: i32, to: i32| {
        let mut part = IcalCst::empty(name);
        push(&mut part, format!("DTSTART:{start}"))?;
        push(&mut part, format!("TZOFFSETFROM:{}", utc_offset(from)))?;
        push(&mut part, format!("TZOFFSETTO:{}", utc_offset(to)))?;
        Ok::<_, CodecError>(part)
    };
    let mut definition = IcalCst::empty("VTIMEZONE");
    push(&mut definition, format!("TZID:{}", zone.name()))?;

    if rules.is_empty() {
        let fixed = NaiveDate::from_ymd_opt(year, 1, 1)
            .ok_or(CodecError::InvalidEvent)?
            .and_time(Default::default());
        let fixed = offset(zone, fixed);
        definition.push_component(observance(
            "STANDARD",
            "19700101T000000".to_owned(),
            fixed,
            fixed,
        )?);
    }

    for (rule, from, to) in rules {
        let (rule, start) = rule.split_once('|').ok_or(CodecError::InvalidEvent)?;
        let name = if to > from { "DAYLIGHT" } else { "STANDARD" };
        let mut part = observance(name, format!("{year}{start}"), *from, *to)?;
        push(&mut part, format!("RRULE:{rule}"))?;
        definition.push_component(part);
    }

    Ok(definition)
}
