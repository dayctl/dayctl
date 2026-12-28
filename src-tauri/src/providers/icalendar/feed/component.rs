use super::super::CodecError;
use ical_wire::value::duration::IcalDuration;
use std::collections::BTreeSet;

#[derive(Default)]
pub(super) struct Component {
    pub(super) lines: Vec<String>,
    pub(super) uid: String,
    pub(super) recurrence_id: String,
    pub(super) starts: String,
    pub(super) sequence: u32,
    pub(super) zones: BTreeSet<String>,
}

pub(super) fn unfold(raw: &[u8]) -> Result<String, CodecError> {
    let raw = raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw);
    let mut text = Vec::with_capacity(raw.len());
    let mut bytes = raw.iter().copied().peekable();
    while let Some(byte) = bytes.next() {
        match byte {
            0 => return Err(CodecError::InvalidResource),
            b'\r' | b'\n' => {
                if byte == b'\r' && bytes.peek() == Some(&b'\n') {
                    bytes.next();
                }
                if matches!(bytes.peek(), Some(b' ' | b'\t')) {
                    bytes.next();
                } else {
                    text.push(b'\n');
                }
            }
            _ => text.push(byte),
        }
    }
    String::from_utf8(text).map_err(|_| CodecError::InvalidResource)
}

pub(super) fn property(line: &str) -> Option<(&str, &str, &str)> {
    let mut quoted = false;
    let colon = line.find(|character| {
        quoted ^= character == '"';
        character == ':' && !quoted
    })?;
    let (head, value) = (&line[..colon], &line[colon + 1..]);
    let (name, parameters) = head.split_once(';').unwrap_or((head, ""));
    Some((name, parameters, value))
}

pub(super) fn zone_name(parameters: &str) -> Option<&str> {
    parameters.split(';').find_map(|parameter| {
        let (name, value) = parameter.split_once('=')?;
        name.eq_ignore_ascii_case("TZID")
            .then(|| value.trim_matches('"'))
    })
}

pub(super) fn text(value: &str) -> Option<String> {
    let mut plain = String::new();
    let mut characters = value.chars();
    while let Some(character) = characters.next() {
        match character {
            '\\' => match characters.next() {
                Some('n' | 'N') => plain.push(' '),
                Some(escaped) => plain.push(escaped),
                None => (),
            },
            _ => plain.push(character),
        }
    }
    let plain: String = plain.trim().chars().take(200).collect();
    (!plain.is_empty()).then_some(plain)
}

pub(super) fn seconds(value: &str) -> Option<i64> {
    let (days, seconds) = IcalDuration::from(value.trim()).nominal()?;
    days.checked_mul(86_400)?.checked_add(seconds)
}
