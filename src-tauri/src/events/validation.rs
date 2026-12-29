mod external;
mod timestamps;
pub use external::{ExternalEventError, validate_external_event};
pub use timestamps::format_timestamp;
pub(crate) use timestamps::{is_calendar_date, normalize_timestamp};

use uuid::Uuid;

use super::model::EventInput;
use crate::database::{Error, Result};

const TITLE_LIMIT: usize = 200;
const LOCATION_LIMIT: usize = 500;
const DESCRIPTION_LIMIT: usize = 10_000;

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
