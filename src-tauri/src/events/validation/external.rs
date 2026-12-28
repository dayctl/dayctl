use super::super::model::EventInput;
use super::length;
use super::timestamps::{is_calendar_date, normalize_timestamp};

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

pub(super) const EXTERNAL_TEXT_LIMIT: usize = 16_384;

pub(super) const EXTERNAL_DESCRIPTION_LIMIT: usize = 1_048_576;
