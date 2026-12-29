use crate::database::{Error, Result};
use time::format_description::well_known::Rfc3339;
use time::{Date, Month, OffsetDateTime, UtcOffset};

pub(super) const INVALID_TIMESTAMP: Error = Error::Invalid("Invalid event date or time.");

pub fn format_timestamp(value: OffsetDateTime) -> String {
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        value.year(),
        u8::from(value.month()),
        value.day(),
        value.hour(),
        value.minute(),
        value.second(),
        value.millisecond()
    )
}

pub(super) fn shape(value: &str) -> String {
    value
        .chars()
        .map(|c| if c.is_ascii_digit() { '0' } else { c })
        .collect()
}

pub(crate) fn is_calendar_date(value: &str) -> bool {
    if shape(value) != "0000-00-00" {
        return false;
    }

    let (Ok(year), Ok(month), Ok(day)) = (
        value[..4].parse::<i32>(),
        value[5..7].parse::<u8>(),
        value[8..].parse::<u8>(),
    ) else {
        return false;
    };

    Month::try_from(month).is_ok_and(|month| Date::from_calendar_date(year, month, day).is_ok())
}

pub(super) fn is_timestamp_shape(value: &str) -> bool {
    let shape = shape(value);
    let Some(rest) = shape.strip_prefix("0000-00-00T00:00:00") else {
        return false;
    };
    let zone = match rest.strip_prefix('.') {
        Some(fraction) => {
            let zone = fraction.trim_start_matches('0');
            if !(1..=3).contains(&(fraction.len() - zone.len())) {
                return false;
            }
            zone
        }
        None => rest,
    };

    if &value[17..18] > "5" {
        return false;
    }
    if zone == "Z" {
        return true;
    }
    if zone != "+00:00" && zone != "-00:00" {
        return false;
    }

    let offset = &value[value.len() - 5..];
    &offset[3..4] <= "5" && (&offset[..2] < "14" || offset == "14:00")
}

pub(crate) fn normalize_timestamp(value: &str) -> Result<String> {
    if !is_timestamp_shape(value) {
        return Err(INVALID_TIMESTAMP);
    }

    OffsetDateTime::parse(value, &Rfc3339)
        .ok()
        .and_then(|parsed| parsed.checked_to_offset(UtcOffset::UTC))
        .filter(|utc| utc.year() >= 0)
        .map(format_timestamp)
        .ok_or(INVALID_TIMESTAMP)
}
