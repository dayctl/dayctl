use super::recurrence::{instant, lines, tzid};
use super::timezone::{self, EventZone};
use chrono::{DateTime, Datelike, NaiveDate, Timelike, Utc};
use chrono_tz::Tz;
use ical_wire::{
    component::vevent::VEVENT,
    prop::{IcalProp, description::DESCRIPTION, location::LOCATION, summary::SUMMARY},
    tree::{
        cst::{IcalCst, IcalItem},
        line::IcalLine,
    },
};

use super::{CalendarResource, CodecError, MAX_RESOURCE_BYTES, mapping, property};
use crate::events::{model::EventInput, validation::validate_external_event};
use crate::providers::mutation::{EventChange, EventField, NewRecurrence};

type Result<T> = std::result::Result<T, CodecError>;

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

    calendar.push(IcalProp::text("PRODID", vec![], "-//Yellowey//EN"));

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

fn validate_text(value: &str) -> Result<()> {
    if value
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(CodecError::InvalidEvent);
    }

    Ok(())
}

fn write_text(event: &mut IcalCst<'_>, name: &'static str, value: &str) -> Result<()> {
    validate_text(value)?;
    event.push(IcalProp::text(name, vec![], value.to_owned()));
    Ok(())
}

fn write_raw(event: &mut IcalCst<'_>, line: &str) -> Result<()> {
    event
        .push_raw(line)
        .map(|_| ())
        .map_err(|_| CodecError::InvalidEvent)
}

fn utc_value(value: DateTime<Utc>) -> Result<String> {
    if !(1..=9999).contains(&value.year()) || value.nanosecond() != 0 {
        return Err(CodecError::UnsupportedEvent);
    }

    Ok(value.format("%Y%m%dT%H%M%SZ").to_string())
}

fn write_date(event: &mut IcalCst<'_>, name: &str, value: &str, all_day: bool) -> Result<()> {
    let line = if all_day {
        let date =
            NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| CodecError::InvalidEvent)?;

        if !(1..=9999).contains(&date.year()) {
            return Err(CodecError::UnsupportedEvent);
        }

        format!("{name};VALUE=DATE:{}", date.format("%Y%m%d"))
    } else {
        let date = DateTime::parse_from_rfc3339(value).map_err(|_| CodecError::InvalidEvent)?;

        format!("{name}:{}", utc_value(date.with_timezone(&Utc))?)
    };

    write_raw(event, &line)
}

fn write_times(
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

fn write_rules(event: &mut IcalCst<'_>, rules: &[String]) -> Result<()> {
    for rule in rules {
        if !rule.starts_with("RRULE:") || rule.chars().any(char::is_control) {
            return Err(CodecError::InvalidEvent);
        }
        write_raw(event, rule)?;
    }

    Ok(())
}

fn recurrence_zone(name: &str, all_day: bool) -> Result<Option<Tz>> {
    let zone: Tz = name.parse().map_err(|_| CodecError::InvalidEvent)?;

    Ok((!all_day && zone != chrono_tz::UTC).then_some(zone))
}

fn add_timezone(calendar: &mut IcalCst<'_>, zone: Tz, starts_at: &str) -> Result<()> {
    let year = instant(starts_at)?.year() - 1;
    if let Some(definition) = timezone::definition(zone, year) {
        calendar.push_component(definition?);
    }

    Ok(())
}

pub(super) fn edit_event<'a>(
    calendar: &IcalCst<'a>,
    change: &EventChange,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let before = mapping::single_event(calendar, None)?;
    let mut result = calendar.clone();
    let mut event = result
        .component::<VEVENT>()
        .ok_or(CodecError::InvalidEvent)?
        .clone();

    let series = ["RRULE", "RDATE", "EXDATE", "EXRULE"]
        .iter()
        .any(|name| lines(&event, name).next().is_some());
    let input = validated(change)?;
    let retimed = change.includes(EventField::Time)
        && (before.all_day, &before.starts_at, &before.ends_at)
            != (input.all_day, &input.starts_at, &input.ends_at);
    if series && (retimed || change.recurrence.is_some()) {
        return Err(CodecError::UnsupportedEvent);
    }

    patch(calendar, &mut event, &before, change, stamp)?;

    if let Some(recurrence) = &change.recurrence {
        let zone = recurrence_zone(&recurrence.time_zone, input.all_day)?;
        if let Some(zone) = zone {
            add_timezone(&mut result, zone, &input.starts_at)?;
        }
        event.items.retain(|item| {
            !matches!(item, IcalItem::Prop(line)
                if ["DTSTART", "DTEND", "DURATION"]
                    .iter()
                    .any(|name| line.name.get().eq_ignore_ascii_case(name)))
        });
        write_times(&result, &mut event, &input, zone.map(|zone| zone.name()))?;
        write_rules(&mut event, &recurrence.rules)?;
    }

    *result
        .component_mut::<VEVENT>()
        .ok_or(CodecError::InvalidEvent)? = event;

    finished(result)
}

pub(super) fn validated(change: &EventChange) -> Result<EventInput> {
    validate_external_event(change.event.clone()).map_err(|_| CodecError::InvalidEvent)
}

pub(super) fn finished(calendar: IcalCst<'_>) -> Result<IcalCst<'_>> {
    if calendar.to_bytes().len() > MAX_RESOURCE_BYTES {
        return Err(CodecError::TooLarge);
    }

    Ok(calendar)
}

pub(super) fn touch(event: &mut IcalCst<'_>, stamp: DateTime<Utc>, moved: bool) -> Result<()> {
    let stamp = utc_value(stamp.with_nanosecond(0).ok_or(CodecError::InvalidEvent)?)?;

    set_line(event, "DTSTAMP", &stamp)?;
    if property(event, "LAST-MODIFIED")?.is_some() {
        set_line(event, "LAST-MODIFIED", &stamp)?;
    }

    if moved {
        let sequence = match property(event, "SEQUENCE")? {
            Some(line) => line
                .raw_value_str()
                .parse::<u32>()
                .map_err(|_| CodecError::InvalidEvent)?,
            None => 0,
        };
        set_line(event, "SEQUENCE", &sequence.saturating_add(1).to_string())?;
    }

    Ok(())
}

pub(super) fn patch(
    calendar: &IcalCst<'_>,
    event: &mut IcalCst<'_>,
    before: &EventInput,
    change: &EventChange,
    stamp: DateTime<Utc>,
) -> Result<()> {
    let input = validated(change)?;
    let time_changed = change.includes(EventField::Time)
        && (before.all_day != input.all_day
            || before.starts_at != input.starts_at
            || before.ends_at != input.ends_at);

    let fields = [
        (
            EventField::Title,
            "SUMMARY",
            Some(before.title.as_str()),
            Some(input.title.as_str()),
        ),
        (
            EventField::Description,
            "DESCRIPTION",
            before.description.as_deref(),
            input.description.as_deref(),
        ),
        (
            EventField::Location,
            "LOCATION",
            before.location.as_deref(),
            input.location.as_deref(),
        ),
    ];

    let mut modified = time_changed || change.recurrence.is_some();

    if time_changed {
        patch_time(calendar, event, before, &input)?;
    }

    for (field, name, old, new) in fields {
        if change.includes(field) && old != new {
            patch_text(event, name, new)?;
            modified = true;
        }
    }

    if modified {
        touch(event, stamp, time_changed || change.recurrence.is_some())?;
    }

    Ok(())
}

fn set_line(event: &mut IcalCst<'_>, name: &'static str, value: &str) -> Result<()> {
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

fn patch_text(event: &mut IcalCst<'_>, name: &'static str, value: Option<&str>) -> Result<()> {
    let Some(line) = property(event, name)? else {
        return match value {
            Some(value) => write_text(event, name, value),
            None => Ok(()),
        };
    };

    if line
        .params
        .iter()
        .any(|param| !param.name.get().eq_ignore_ascii_case("LANGUAGE"))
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

fn patch_time(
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

pub(super) fn write_zoned_date(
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
