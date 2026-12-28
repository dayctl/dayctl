use super::super::super::recurrence::tzid;
use super::super::super::timezone::EventZone;
use super::super::super::{CodecError, property};
use super::super::{Result, utc_value, validate_text, write_date, write_raw, write_text};
use crate::events::model::EventInput;
use chrono::{DateTime, Utc};
use ical_wire::{
    prop::{description::DESCRIPTION, location::LOCATION, summary::SUMMARY},
    tree::{
        cst::{IcalCst, IcalItem},
        line::IcalLine,
    },
};

pub fn set_line(event: &mut IcalCst<'_>, name: &'static str, value: &str) -> Result<()> {
    property(event, name)?;
    let line = IcalLine::text(name, value.to_owned());

    match event.items.iter_mut().find_map(|item| match item {
        IcalItem::Prop(line) if line.name.get().eq_ignore_ascii_case(name) => Some(line),
        _ => None,
    }) {
        Some(existing) => *existing = line,
        None => {
            event.push_line(line);
        }
    }

    Ok(())
}

pub fn patch_text(event: &mut IcalCst<'_>, name: &'static str, value: Option<&str>) -> Result<()> {
    let Some(line) = property(event, name)? else {
        return match value {
            Some(value) => write_text(event, name, value),
            None => Ok(()),
        };
    };

    if line
        .params
        .iter()
        .map(|param| param.name.get().to_ascii_uppercase())
        .any(|name| name != "LANGUAGE" && !name.starts_with("X-"))
    {
        return Err(CodecError::UnsupportedEvent);
    }

    let Some(value) = value else {
        event.items.retain(|item| {
            !matches!(item, IcalItem::Prop(line)
                if line.name.get().eq_ignore_ascii_case(name))
        });

        return Ok(());
    };

    validate_text(value)?;

    match name {
        "SUMMARY" => event
            .prop_mut::<SUMMARY>()
            .ok_or(CodecError::InvalidEvent)?
            .set_text(value),
        "DESCRIPTION" => event
            .prop_mut::<DESCRIPTION>()
            .ok_or(CodecError::InvalidEvent)?
            .set_text(value),
        "LOCATION" => event
            .prop_mut::<LOCATION>()
            .ok_or(CodecError::InvalidEvent)?
            .set_text(value),
        _ => return Err(CodecError::UnsupportedEvent),
    }

    Ok(())
}

pub fn patch_time(
    calendar: &IcalCst<'_>,
    event: &mut IcalCst<'_>,
    before: &EventInput,
    input: &EventInput,
) -> Result<()> {
    let start = property(event, "DTSTART")?.ok_or(CodecError::InvalidEvent)?;
    let start_zone = tzid(start);

    let end_zone = match property(event, "DTEND")? {
        Some(line) => tzid(line),
        None => start_zone.clone(),
    };

    let rewrite_start = before.all_day != input.all_day || before.starts_at != input.starts_at;

    let instant = !input.all_day && input.starts_at == input.ends_at;

    let rewrite_end = before.all_day != input.all_day
        || before.ends_at != input.ends_at
        || property(event, "DURATION")?.is_some()
        || property(event, "DTEND")?.is_none()
        || instant;

    event.items.retain(|item| match item {
        IcalItem::Prop(line) => {
            let name = line.name.get();

            !((rewrite_start && name.eq_ignore_ascii_case("DTSTART"))
                || (rewrite_end
                    && (name.eq_ignore_ascii_case("DTEND")
                        || name.eq_ignore_ascii_case("DURATION"))))
        }
        _ => true,
    });

    if rewrite_start {
        write_zoned_date(
            calendar,
            event,
            "DTSTART",
            &input.starts_at,
            input.all_day,
            start_zone.as_deref(),
        )?;
    }

    if rewrite_end && !instant {
        write_zoned_date(
            calendar,
            event,
            "DTEND",
            &input.ends_at,
            input.all_day,
            end_zone.as_deref(),
        )?;
    }

    Ok(())
}

pub fn write_zoned_date(
    calendar: &IcalCst<'_>,
    event: &mut IcalCst<'_>,
    name: &str,
    value: &str,
    all_day: bool,
    tzid: Option<&str>,
) -> Result<()> {
    let Some(tzid) = tzid.filter(|_| !all_day) else {
        return write_date(event, name, value, all_day);
    };

    if tzid.contains('"') || tzid.chars().any(char::is_control) {
        return Err(CodecError::UnsupportedEvent);
    }

    let instant = DateTime::parse_from_rfc3339(value)
        .map_err(|_| CodecError::InvalidEvent)?
        .with_timezone(&Utc);

    utc_value(instant)?;

    let local = EventZone::resolve(calendar, tzid)?.local(instant)?;

    write_raw(
        event,
        &format!("{name};TZID=\"{tzid}\":{}", local.format("%Y%m%dT%H%M%S")),
    )
}
