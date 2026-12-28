use super::super::CodecError;
use chrono::{Datelike, NaiveDate, NaiveDateTime, Offset, TimeDelta, TimeZone};
use chrono_tz::Tz;
use ical_wire::tree::cst::IcalCst;

pub(super) type Rule = (String, i32, i32);

pub fn definition(zone: Tz, year: i32) -> Option<Result<IcalCst<'static>, CodecError>> {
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

pub(super) fn offset(zone: Tz, instant: NaiveDateTime) -> i32 {
    zone.offset_from_utc_datetime(&instant)
        .fix()
        .local_minus_utc()
}

pub(super) fn transitions(zone: Tz, year: i32) -> Vec<Rule> {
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

pub(super) fn utc_offset(seconds: i32) -> String {
    let sign = if seconds < 0 { '-' } else { '+' };
    let minutes = seconds.unsigned_abs() / 60;

    format!("{sign}{:02}{:02}", minutes / 60, minutes % 60)
}

pub(super) fn component(
    zone: Tz,
    year: i32,
    rules: &[Rule],
) -> Result<IcalCst<'static>, CodecError> {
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

pub(super) const MAX_OBSERVANCES: usize = 8;

pub(super) const MAX_ONSETS: usize = 2048;
