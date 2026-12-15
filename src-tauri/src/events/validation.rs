use time::format_description::well_known::Rfc3339;
use time::{Date, Month, OffsetDateTime, UtcOffset};
use uuid::Uuid;

use super::model::EventInput;
use crate::database::{Error, Result};

const TITLE_LIMIT: usize = 200;
const LOCATION_LIMIT: usize = 500;
const DESCRIPTION_LIMIT: usize = 10_000;

const EXTERNAL_TEXT_LIMIT: usize = 16_384;
const EXTERNAL_DESCRIPTION_LIMIT: usize = 1_048_576;
const INVALID_TIMESTAMP: Error = Error::Invalid("Invalid event date or time.");

pub fn validate_id(id: &str) -> Result<()> {
    match Uuid::try_parse(id) {
        Ok(parsed) if parsed.to_string() == id => Ok(()),
        _ => Err(Error::Invalid("Invalid event identifier.")),
    }
}

pub(super) fn validate_text(
    title: &str,
    location: Option<String>,
    description: Option<String>,
    untitled_allowed: bool,
) -> Result<(String, Option<String>, Option<String>)> {
    let title = trim(title).to_owned();
    let location = optional(location);
    let description = optional(description);

    if title.is_empty() && !untitled_allowed {
        return Err(Error::Invalid("Event title is required."));
    }
    if length(&title) > TITLE_LIMIT {
        return Err(Error::Invalid("Event title cannot exceed 200 characters."));
    }
    if location.as_deref().map_or(0, length) > LOCATION_LIMIT {
        return Err(Error::Invalid("Location cannot exceed 500 characters."));
    }
    if description.as_deref().map_or(0, length) > DESCRIPTION_LIMIT {
        return Err(Error::Invalid(
            "Description cannot exceed 10000 characters.",
        ));
    }
    Ok((title, location, description))
}

pub fn validate_event(input: EventInput) -> Result<EventInput> {
    validate(input, false, None)
}

pub fn validate_untitled_event(input: EventInput) -> Result<EventInput> {
    validate(input, true, None)
}

pub fn validate_edit(
    input: EventInput,
    previous: &EventInput,
    untitled_allowed: bool,
) -> Result<EventInput> {
    validate(input, untitled_allowed, Some(previous))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ExternalEventError {
    Timestamp,
    Range,
    ContentLimit,
}

pub fn validate_external_event(
    input: EventInput,
) -> std::result::Result<EventInput, ExternalEventError> {
    let longest_location = input.location.as_deref().map_or(0, length);
    if length(&input.title) > EXTERNAL_TEXT_LIMIT
        || longest_location > EXTERNAL_TEXT_LIMIT
        || input.description.as_deref().map_or(0, length) > EXTERNAL_DESCRIPTION_LIMIT
    {
        return Err(ExternalEventError::ContentLimit);
    }
    let (starts_at, ends_at) = if input.all_day {
        if !is_calendar_date(&input.starts_at) || !is_calendar_date(&input.ends_at) {
            return Err(ExternalEventError::Timestamp);
        }
        if input.ends_at <= input.starts_at {
            return Err(ExternalEventError::Range);
        }
        (input.starts_at, input.ends_at)
    } else {
        let parse = |value| normalize_timestamp(value).map_err(|_| ExternalEventError::Timestamp);
        let (starts_at, ends_at) = (parse(&input.starts_at)?, parse(&input.ends_at)?);
        if ends_at < starts_at {
            return Err(ExternalEventError::Range);
        }
        (starts_at, ends_at)
    };
    let present = |text: Option<String>| text.filter(|text| !text.is_empty());
    Ok(EventInput {
        starts_at,
        ends_at,
        location: present(input.location),
        description: present(input.description),
        ..input
    })
}

fn validate(
    mut input: EventInput,
    untitled_allowed: bool,
    previous: Option<&EventInput>,
) -> Result<EventInput> {
    let kept = |new: &str, old: &str| trim(new) == trim(old);
    let kept_title = previous
        .filter(|old| kept(&input.title, &old.title))
        .map(|old| old.title.clone());
    let kept_location = previous
        .filter(|old| {
            kept(
                input.location.as_deref().unwrap_or_default(),
                old.location.as_deref().unwrap_or_default(),
            )
        })
        .map(|old| old.location.clone());
    let kept_description = previous
        .filter(|old| {
            kept(
                input.description.as_deref().unwrap_or_default(),
                old.description.as_deref().unwrap_or_default(),
            )
        })
        .map(|old| old.description.clone());

    if kept_title.is_some() {
        input.title = "kept".into();
    }
    if kept_location.is_some() {
        input.location = None;
    }
    if kept_description.is_some() {
        input.description = None;
    }
    let (title, location, description) = validate_text(
        &input.title,
        input.location,
        input.description,
        untitled_allowed,
    )?;
    let title = kept_title.unwrap_or(title);
    let location = kept_location.unwrap_or(location);
    let description = kept_description.unwrap_or(description);

    let (starts_at, ends_at) = if input.all_day {
        if !is_calendar_date(&input.starts_at) || !is_calendar_date(&input.ends_at) {
            return Err(Error::Invalid("Invalid calendar date."));
        }
        if input.ends_at <= input.starts_at {
            return Err(Error::Invalid("End date must be after start date."));
        }
        (input.starts_at, input.ends_at)
    } else {
        let starts_at = normalize_timestamp(&input.starts_at)?;
        let ends_at = normalize_timestamp(&input.ends_at)?;

        let was_instant = previous.is_some_and(|old| !old.all_day && old.starts_at == old.ends_at);
        if ends_at < starts_at || (ends_at == starts_at && !was_instant) {
            return Err(Error::Invalid("End time must be after start time."));
        }
        (starts_at, ends_at)
    };

    Ok(EventInput {
        calendar_id: input.calendar_id,
        title,
        all_day: input.all_day,
        starts_at,
        ends_at,
        location,
        description,
    })
}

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

fn trim(value: &str) -> &str {
    value.trim_matches(|c: char| (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}')
}

fn optional(value: Option<String>) -> Option<String> {
    value
        .map(|text| trim(&text).to_owned())
        .filter(|text| !text.is_empty())
}

fn length(value: &str) -> usize {
    value.encode_utf16().count()
}

fn shape(value: &str) -> String {
    value
        .chars()
        .map(|c| if c.is_ascii_digit() { '0' } else { c })
        .collect()
}

fn is_calendar_date(value: &str) -> bool {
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

fn is_timestamp_shape(value: &str) -> bool {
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

fn normalize_timestamp(value: &str) -> Result<String> {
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
