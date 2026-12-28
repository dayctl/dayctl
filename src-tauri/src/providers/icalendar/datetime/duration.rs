use super::super::CodecError;
use super::Result;
use ical_wire::{tree::line::IcalLine, value::duration::IcalDuration};

pub(super) fn take_unit(text: &str, unit: u8) -> (bool, &str) {
    let digits = text.bytes().take_while(u8::is_ascii_digit).count();

    if digits > 0 && text.as_bytes().get(digits) == Some(&unit) {
        (true, &text[digits + 1..])
    } else {
        (false, text)
    }
}

pub fn parse_duration(line: &IcalLine<'_>, all_day: bool) -> Result<(i64, i64)> {
    let raw = line.raw_value_str();

    let span = raw
        .strip_prefix('+')
        .unwrap_or(&raw)
        .strip_prefix('P')
        .ok_or(CodecError::InvalidEvent)?;

    let (date, time) = span
        .split_once('T')
        .map_or((span, None), |(date, time)| (date, Some(time)));

    let (weeks, date) = take_unit(date, b'W');
    let (days, date) = take_unit(date, b'D');
    let (hours, rest) = take_unit(time.unwrap_or(""), b'H');
    let (minutes, rest) = take_unit(rest, b'M');
    let (seconds, rest) = take_unit(rest, b'S');
    let timed = hours || minutes || seconds;

    if !line.params.is_empty()
        || !date.is_empty()
        || !rest.is_empty()
        || time.is_some() != timed
        || !(weeks || days || timed)
        || (weeks && (days || timed))
        || (hours && !minutes && seconds)
        || (all_day && timed)
    {
        return Err(CodecError::InvalidEvent);
    }

    IcalDuration::from(raw.as_ref())
        .nominal()
        .filter(|duration| *duration != (0, 0))
        .ok_or(CodecError::InvalidEvent)
}
