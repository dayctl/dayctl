use super::super::model::{Error, Result};
use super::super::time::{Schedule, Zone};
use super::DATE;
use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime};

pub fn until_value(schedule: &Schedule, last: NaiveDate) -> String {
    let end_of_day = last.and_time(NaiveTime::from_hms_opt(23, 59, 59).unwrap_or_default());
    match schedule {
        Schedule::AllDay { .. } => last.format("%Y%m%d").to_string(),
        Schedule::Timed {
            zone: Zone::Floating,
            ..
        } => end_of_day.format("%Y%m%dT%H%M%S").to_string(),
        Schedule::Timed { zone, .. } => zone
            .instant(end_of_day, chrono_tz::UTC)
            .format("%Y%m%dT%H%M%SZ")
            .to_string(),
    }
}

pub fn until_date(schedule: &Schedule, value: &str) -> Option<String> {
    let local: NaiveDateTime = match schedule {
        Schedule::AllDay { .. } => NaiveDate::parse_from_str(value, "%Y%m%d")
            .ok()?
            .and_time(NaiveTime::MIN),
        Schedule::Timed {
            zone: Zone::Floating,
            ..
        } => NaiveDateTime::parse_from_str(value, "%Y%m%dT%H%M%S").ok()?,
        Schedule::Timed { zone, .. } => {
            let instant = NaiveDateTime::parse_from_str(value.strip_suffix('Z')?, "%Y%m%dT%H%M%S")
                .ok()?
                .and_utc();
            zone.local(instant, chrono_tz::UTC)
        }
    };
    Some(local.date().format(DATE).to_string())
}

pub(super) fn check_position(start: NaiveDate, position: i8) -> Result<()> {
    let from_start = i8::try_from((start.day() - 1) / 7 + 1).unwrap_or(0);
    let is_last = (start + chrono::TimeDelta::days(7)).month() != start.month();
    let valid = match position {
        -1 => is_last,
        1..=4 => position == from_start,
        _ => false,
    };
    if valid {
        Ok(())
    } else {
        Err(Error::Invalid(
            "The weekday position does not match the start date.",
        ))
    }
}

pub(super) const MAX_INTERVAL: u32 = 999;

pub(super) const MAX_COUNT: u32 = 999;
