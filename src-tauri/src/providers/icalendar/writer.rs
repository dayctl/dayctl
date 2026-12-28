mod creation;
mod editing;
pub use creation::create_event;
use editing::set_line;
pub(super) use editing::{edit_event, patch, write_zoned_date};

use chrono::{DateTime, Datelike, NaiveDate, Timelike, Utc};
use ical_wire::{prop::IcalProp, tree::cst::IcalCst};

use super::{CodecError, MAX_RESOURCE_BYTES, property};
use crate::events::{model::EventInput, validation::validate_external_event};
use crate::providers::mutation::EventChange;

type Result<T> = std::result::Result<T, CodecError>;

fn validate_text(value: &str) -> Result<()> {
    if value
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(CodecError::InvalidEvent);
    }

    Ok(())
}

pub(super) fn write_text(event: &mut IcalCst<'_>, name: &'static str, value: &str) -> Result<()> {
    validate_text(value)?;
    event.push(IcalProp::text(name, vec![], value.to_owned()));
    Ok(())
}

pub(super) fn write_raw(event: &mut IcalCst<'_>, line: &str) -> Result<()> {
    event
        .push_raw(line)
        .map(|_| ())
        .map_err(|_| CodecError::InvalidEvent)
}

pub(super) fn utc_value(value: DateTime<Utc>) -> Result<String> {
    if !(1..=9999).contains(&value.year()) || value.nanosecond() != 0 {
        return Err(CodecError::UnsupportedEvent);
    }

    Ok(value.format("%Y%m%dT%H%M%SZ").to_string())
}

pub(super) fn write_date(
    event: &mut IcalCst<'_>,
    name: &str,
    value: &str,
    all_day: bool,
) -> Result<()> {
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
