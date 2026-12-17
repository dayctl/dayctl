use chrono_tz::Tz;
use ical_wire::{
    component::vevent::VEVENT,
    prop::{description::DESCRIPTION, location::LOCATION, summary::SUMMARY},
    tree::cst::IcalCst,
};

use super::{CodecError, datetime::read_range, property};
use crate::events::{model::EventInput, validation::validate_external_event};

pub(super) fn single_event(
    calendar: &IcalCst<'_>,
    viewer: Option<Tz>,
) -> Result<EventInput, CodecError> {
    let mut events = calendar.components::<VEVENT>();
    let event = events.next().ok_or(CodecError::InvalidEvent)?;

    if events.next().is_some() || property(event, "RECURRENCE-ID")?.is_some() {
        return Err(CodecError::UnsupportedEvent);
    }

    event_input(calendar, event, viewer)
}

pub(super) fn event_input(
    calendar: &IcalCst<'_>,
    event: &IcalCst<'_>,
    viewer: Option<Tz>,
) -> Result<EventInput, CodecError> {
    for name in ["SUMMARY", "DESCRIPTION", "LOCATION"] {
        property(event, name)?;
    }

    let (all_day, starts_at, ends_at) = read_range(calendar, event, viewer)?;

    validate_external_event(EventInput {
        calendar_id: None,
        title: event
            .prop::<SUMMARY>()
            .map(|value| value.0.to_string())
            .filter(|title| !title.trim().is_empty())
            .unwrap_or_else(|| "(No title)".to_owned()),
        description: event.prop::<DESCRIPTION>().map(|value| value.0.to_string()),
        location: event.prop::<LOCATION>().map(|value| value.0.to_string()),
        all_day,
        starts_at,
        ends_at,
    })
    .map_err(|_| CodecError::InvalidEvent)
}
