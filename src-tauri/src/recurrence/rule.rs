use std::collections::HashMap;

use chrono::{DateTime, NaiveDate, NaiveDateTime, TimeZone, Utc};
use rrule::{RRule, Tz, Unvalidated};

use super::model::{Error, Result};
use super::time::{Schedule, Zone};

const MAX_LENGTH: usize = 512;
const MAX_INTERVAL: u32 = 1_000;
const MAX_COUNT: u32 = 100_000;
pub(super) const INVALID: Error = Error::Invalid("Invalid recurrence rule.");

pub(super) struct Parsed {
    pub rule: RRule<Unvalidated>,
    pub count: Option<u32>,
    pub until: Option<Until>,
    pub period_days: Result<i64>,
}

#[derive(Clone, Copy)]
pub(super) enum Until {
    Local(NaiveDateTime),
    Instant(DateTime<Utc>),
}

pub(super) fn civil(local: NaiveDateTime) -> DateTime<Tz> {
    Tz::UTC.from_utc_datetime(&local)
}

pub(super) fn canonical(text: &str) -> Result<String> {
    if text.len() > MAX_LENGTH {
        return Err(Error::Limit("The recurrence rule is too long."));
    }
    if !text.bytes().all(|byte| byte.is_ascii_graphic()) {
        return Err(INVALID);
    }
    let upper = text.to_ascii_uppercase();
    Ok(upper.strip_prefix("RRULE:").unwrap_or(&upper).to_owned())
}

pub(super) fn parse(text: &str, schedule: &Schedule) -> Result<Parsed> {
    let mut parts = HashMap::new();
    for part in text.split(';') {
        let (name, value) = part.split_once('=').ok_or(INVALID)?;
        if value.is_empty() || parts.insert(name, value).is_some() {
            return Err(INVALID);
        }
    }
    let number = |name: &str, max: u32| match parts.get(name) {
        None => Ok(None),
        Some(value) => match value.parse::<u32>() {
            Ok(0) | Err(_) => Err(INVALID),
            Ok(number) if number > max => Err(Error::Limit("The recurrence rule is too large.")),
            Ok(number) => Ok(Some(number)),
        },
    };
    let interval = number("INTERVAL", MAX_INTERVAL)?.unwrap_or(1);
    let count = number("COUNT", MAX_COUNT)?;
    if count.is_some() && parts.contains_key("UNTIL") {
        return Err(Error::Invalid("Use either COUNT or UNTIL, not both."));
    }
    check_dates(&parts)?;
    let until = parts
        .get("UNTIL")
        .map(|value| parse_until(value, schedule))
        .transpose()?;
    let rule: RRule<Unvalidated> = text
        .split(';')
        .filter(|part| !part.starts_with("UNTIL=") && !part.starts_with("COUNT="))
        .collect::<Vec<_>>()
        .join(";")
        .parse()
        .map_err(|_| INVALID)?;
    rule.clone()
        .validate(civil(schedule.position()))
        .map_err(|_| INVALID)?;
    Ok(Parsed {
        rule,
        count,
        until,
        period_days: period_days(&parts).map(|days| days * i64::from(interval)),
    })
}

fn period_days(parts: &HashMap<&str, &str>) -> Result<i64> {
    let has = |name| parts.contains_key(name);
    let days = match parts.get("FREQ") {
        Some(&"DAILY") => 1,
        Some(&"WEEKLY") => 7,
        Some(&"MONTHLY") => 28,
        Some(&"YEARLY") => 365,
        _ => {
            return Err(Error::Unsupported(
                "Sub-daily recurrence cannot be expanded.",
            ));
        }
    };
    if has("BYHOUR") || has("BYMINUTE") || has("BYSECOND") {
        return Err(Error::Unsupported(
            "Sub-daily recurrence cannot be expanded.",
        ));
    }
    if days == 7 && has("BYSETPOS") {
        return Err(Error::Unsupported("Weekly BYSETPOS cannot be expanded."));
    }
    if has("BYWEEKNO") && !has("BYDAY") {
        return Err(Error::Unsupported(
            "BYWEEKNO without BYDAY cannot be expanded.",
        ));
    }
    Ok(days)
}

fn check_dates(parts: &HashMap<&str, &str>) -> Result<()> {
    let list = |name: &str| {
        parts
            .get(name)
            .into_iter()
            .flat_map(|value| value.split(','))
    };
    let ordinal_allowed = matches!(parts.get("FREQ"), Some(&"MONTHLY" | &"YEARLY"))
        && !parts.contains_key("BYWEEKNO");
    if !ordinal_allowed && list("BYDAY").any(|day| day.len() > 2) {
        return Err(Error::Invalid(
            "Ordinal weekdays need a monthly or yearly rule.",
        ));
    }
    let days: Vec<i32> = list("BYMONTHDAY")
        .map(|day| day.parse().map_err(|_| INVALID))
        .collect::<Result<_>>()?;
    if days.contains(&0) {
        return Err(INVALID);
    }
    let longest = list("BYMONTH")
        .filter_map(|month| match month.parse::<u32>() {
            Ok(2) => Some(29),
            Ok(4 | 6 | 9 | 11) => Some(30),
            Ok(1..=12) => Some(31),
            _ => None,
        })
        .max();
    if let Some(longest) = longest
        && !days.is_empty()
        && days.iter().all(|day| day.unsigned_abs() > longest)
    {
        return Err(Error::Invalid("The rule never matches a real date."));
    }
    Ok(())
}

fn parse_until(value: &str, schedule: &Schedule) -> Result<Until> {
    let mismatch = Error::Invalid("UNTIL does not match the series start.");
    let timestamp =
        |text| NaiveDateTime::parse_from_str(text, "%Y%m%dT%H%M%S").map_err(|_| mismatch);
    let until = match schedule {
        Schedule::AllDay { .. } => Until::Local(
            NaiveDate::parse_from_str(value, "%Y%m%d")
                .map_err(|_| mismatch)?
                .and_time(Default::default()),
        ),
        Schedule::Timed {
            zone: Zone::Floating,
            ..
        } => Until::Local(timestamp(value)?),
        Schedule::Timed { .. } => {
            Until::Instant(timestamp(value.strip_suffix('Z').ok_or(mismatch)?)?.and_utc())
        }
    };
    let before_start = match (until, schedule) {
        (Until::Local(local), _) => local < schedule.position(),
        (Until::Instant(instant), Schedule::Timed { zone, .. }) => {
            instant < zone.instant(schedule.position(), chrono_tz::UTC)
        }
        _ => false,
    };
    if before_start {
        return Err(Error::Invalid("UNTIL is before the series start."));
    }
    Ok(until)
}
