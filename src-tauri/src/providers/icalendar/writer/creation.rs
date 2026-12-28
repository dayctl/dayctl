use super::super::recurrence::instant;
use super::super::timezone::{self};
use super::super::{CalendarResource, CodecError, MAX_RESOURCE_BYTES};
use super::editing::write_zoned_date;
use super::{Result, utc_value, write_raw, write_text};
use crate::events::{model::EventInput, validation::validate_external_event};
use crate::providers::mutation::NewRecurrence;
use chrono::{DateTime, Datelike, Utc};
use chrono_tz::Tz;
use ical_wire::{prop::IcalProp, tree::cst::IcalCst};

pub fn create_event(
    uid: &str,
    input: EventInput,
    recurrence: Option<&NewRecurrence>,
    stamp: DateTime<Utc>,
) -> Result<CalendarResource<'static>> {
    if uid.trim().is_empty() || uid.len() > 1024 || uid.chars().any(char::is_control) {
        return Err(CodecError::InvalidEvent);
    }

    let input = validate_external_event(input).map_err(|_| CodecError::InvalidEvent)?;

    let mut calendar = IcalCst::v2();
    let mut event = IcalCst::empty("VEVENT");

    calendar.push(IcalProp::text("PRODID", vec![], "-//dayctl//EN"));

    write_text(&mut event, "UID", uid)?;
    write_text(&mut event, "SUMMARY", &input.title)?;

    for (name, value) in [
        ("DESCRIPTION", input.description.as_deref()),
        ("LOCATION", input.location.as_deref()),
    ] {
        if let Some(value) = value {
            write_text(&mut event, name, value)?;
        }
    }

    write_raw(&mut event, &format!("DTSTAMP:{}", utc_value(stamp)?))?;

    let zone = match recurrence {
        Some(recurrence) => {
            write_rules(&mut event, &recurrence.rules)?;
            recurrence_zone(&recurrence.time_zone, input.all_day)?
        }
        None => None,
    };
    if let Some(zone) = zone {
        add_timezone(&mut calendar, zone, &input.starts_at)?;
    }
    write_times(&calendar, &mut event, &input, zone.map(|zone| zone.name()))?;

    calendar.push_component(event);

    if calendar.to_bytes().len() > MAX_RESOURCE_BYTES {
        return Err(CodecError::TooLarge);
    }

    Ok(CalendarResource(calendar))
}

pub(super) fn add_timezone(calendar: &mut IcalCst<'_>, zone: Tz, starts_at: &str) -> Result<()> {
    let year = instant(starts_at)?.year() - 1;
    if let Some(definition) = timezone::definition(zone, year) {
        calendar.push_component(definition?);
    }

    Ok(())
}

pub(super) fn write_times(
    calendar: &IcalCst<'_>,
    event: &mut IcalCst<'_>,
    input: &EventInput,
    tzid: Option<&str>,
) -> Result<()> {
    write_zoned_date(
        calendar,
        event,
        "DTSTART",
        &input.starts_at,
        input.all_day,
        tzid,
    )?;
    if input.all_day || input.starts_at != input.ends_at {
        write_zoned_date(
            calendar,
            event,
            "DTEND",
            &input.ends_at,
            input.all_day,
            tzid,
        )?;
    }

    Ok(())
}

pub(super) fn write_rules(event: &mut IcalCst<'_>, rules: &[String]) -> Result<()> {
    for rule in rules {
        if !rule.starts_with("RRULE:") || rule.chars().any(char::is_control) {
            return Err(CodecError::InvalidEvent);
        }
        write_raw(event, rule)?;
    }

    Ok(())
}

pub(super) fn recurrence_zone(name: &str, all_day: bool) -> Result<Option<Tz>> {
    let zone: Tz = name.parse().map_err(|_| CodecError::InvalidEvent)?;

    Ok((!all_day && zone != chrono_tz::UTC).then_some(zone))
}
