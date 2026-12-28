mod creation;
mod editing;
mod movement;
mod parsing;
mod recurrence;
mod times;

use super::create_event;
use super::{CalendarResource, CodecError, MAX_RESOURCE_BYTES};
use crate::providers::mutation::{EventChange, EventField};
use chrono::{TimeZone, Utc};

const RESOURCE: &str = concat!(
    "BEGIN:VCALENDAR\r\n",
    "VERSION:2.0\r\n",
    "PRODID:-//dayctl//EN\r\n",
    "BEGIN:VEVENT\r\n",
    "UID:test-event\r\n",
    "DTSTAMP:20261217T120000Z\r\n",
    "DTSTART:20261220T090000Z\r\n",
    "DTEND:20261220T100000Z\r\n",
    "SUMMARY:Meeting\r\n",
    "RRULE:FREQ=WEEKLY\r\n",
    "EXDATE:20261227T090000Z\r\n",
    "ATTENDEE:mailto:a@example.com\r\n",
    "ATTENDEE:mailto:b@example.com\r\n",
    "X-CUSTOM:preserve\r\n",
    "BEGIN:VALARM\r\n",
    "ACTION:DISPLAY\r\n",
    "DESCRIPTION:Reminder\r\n",
    "TRIGGER:-PT15M\r\n",
    "END:VALARM\r\n",
    "END:VEVENT\r\n",
    "END:VCALENDAR\r\n",
);

fn standalone_resource() -> String {
    RESOURCE
        .replace("RRULE:FREQ=WEEKLY\r\n", "")
        .replace("EXDATE:20261227T090000Z\r\n", "")
}

fn vevent(lines: &[&str]) -> String {
    format!(
        "BEGIN:VEVENT\r\nUID:series\r\n{}\r\nEND:VEVENT\r\n",
        lines.join("\r\n")
    )
}

fn starts(raw: &str) -> Vec<String> {
    CalendarResource::parse(raw)
        .unwrap()
        .instances(chrono_tz::UTC, window())
        .unwrap()
        .into_iter()
        .map(|instance| instance.input.starts_at)
        .collect()
}

fn window() -> (chrono::DateTime<Utc>, chrono::DateTime<Utc>) {
    (
        Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap(),
        Utc.with_ymd_and_hms(2027, 12, 1, 0, 0, 0).unwrap(),
    )
}

fn resource(body: &str) -> String {
    format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{body}END:VCALENDAR\r\n")
}
