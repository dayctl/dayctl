use super::create_event;
use super::{CalendarResource, CodecError, MAX_RESOURCE_BYTES};
use crate::providers::mutation::{EventChange, EventField};
use chrono::{TimeZone, Utc};

const RESOURCE: &str = concat!(
    "BEGIN:VCALENDAR\r\n",
    "VERSION:2.0\r\n",
    "PRODID:-//Yellowey//EN\r\n",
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

#[test]
fn preserves_original_resource() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();

    assert_eq!(calendar.serialize(), RESOURCE.as_bytes());
}

#[test]
fn rejects_multiple_calendars() {
    let raw = RESOURCE.repeat(2);

    assert!(CalendarResource::parse(&raw).is_err());
}

#[test]
fn rejects_invalid_envelopes() {
    for raw in [
        RESOURCE.replace("END:VEVENT", "END:VTODO"),
        RESOURCE.replace("END:VCALENDAR\r\n", ""),
        RESOURCE.replace("VERSION:2.0", "VERSION:1.0"),
        RESOURCE.replace("VERSION:2.0\r\n", ""),
    ] {
        assert!(CalendarResource::parse(&raw).is_err());
    }
}

#[test]
fn rejects_oversized_resources() {
    let raw = "x".repeat(MAX_RESOURCE_BYTES + 1);

    assert!(matches!(
        CalendarResource::parse(&raw),
        Err(CodecError::TooLarge)
    ));
}

#[test]
fn maps_utc_event() {
    let event = CalendarResource::parse(RESOURCE)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(event.title, "Meeting");
    assert_eq!(event.starts_at, "2026-12-20T09:00:00.000Z");
    assert_eq!(event.ends_at, "2026-12-20T10:00:00.000Z");
    assert!(!event.all_day);
}

#[test]
fn maps_all_day_event() {
    let raw = RESOURCE
        .replace("DTSTART:20261220T090000Z", "DTSTART;VALUE=DATE:20261220")
        .replace("DTEND:20261220T100000Z", "DTEND;VALUE=DATE:20261221");

    let event = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert!(event.all_day);
    assert_eq!(event.starts_at, "2026-12-20");
    assert_eq!(event.ends_at, "2026-12-21");
}

#[test]
fn decodes_escaped_text() {
    let raw = RESOURCE.replace("SUMMARY:Meeting", "SUMMARY:Meeting\\, Prague\\nNext line");

    let event = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(event.title, "Meeting, Prague\nNext line");
}

#[test]
fn rejects_duplicate_start() {
    let raw = RESOURCE.replace(
        "DTSTART:20261220T090000Z",
        "DTSTART:20261220T090000Z\r\nDTSTART:20261221T090000Z",
    );

    assert!(
        CalendarResource::parse(&raw)
            .unwrap()
            .single_event_input()
            .is_err()
    );
}

#[test]
fn maps_named_timezone() {
    let raw = RESOURCE
        .replace(
            "DTSTART:20261220T090000Z",
            "DTSTART;TZID=Europe/Prague:20261220T090000",
        )
        .replace(
            "DTEND:20261220T100000Z",
            "DTEND;TZID=Europe/Prague:20261220T100000",
        );

    let event = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(event.starts_at, "2026-12-20T08:00:00.000Z");
    assert_eq!(event.ends_at, "2026-12-20T09:00:00.000Z");
}

#[test]
fn floating_time_requires_explicit_timezone() {
    let raw = RESOURCE
        .replace("DTSTART:20261220T090000Z", "DTSTART:20261220T090000")
        .replace("DTEND:20261220T100000Z", "DTEND:20261220T100000");

    let calendar = CalendarResource::parse(&raw).unwrap();

    assert!(matches!(
        calendar.single_event_input(),
        Err(CodecError::UnsupportedEvent)
    ));

    let event = calendar
        .single_event_input_in(chrono_tz::Europe::Prague)
        .unwrap();

    assert_eq!(event.starts_at, "2026-12-20T08:00:00.000Z");
}

#[test]
fn rejects_unknown_timezone() {
    let raw = RESOURCE.replace(
        "DTSTART:20261220T090000Z",
        "DTSTART;TZID=Unknown/Zone:20261220T090000",
    );

    assert!(
        CalendarResource::parse(&raw)
            .unwrap()
            .single_event_input()
            .is_err()
    );
}

#[test]
fn maps_ambiguous_time_to_first_occurrence() {
    let raw = RESOURCE
        .replace(
            "DTSTART:20261220T090000Z",
            "DTSTART;TZID=Europe/Prague:20261025T023000",
        )
        .replace(
            "DTEND:20261220T100000Z",
            "DTEND;TZID=Europe/Prague:20261025T040000",
        );

    let event = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(event.starts_at, "2026-10-25T00:30:00.000Z");
}

#[test]
fn prefers_embedded_timezone_definition() {
    let raw = RESOURCE
        .replace(
            "BEGIN:VEVENT",
            concat!(
                "BEGIN:VTIMEZONE\r\n",
                "TZID:Europe/Prague\r\n",
                "BEGIN:STANDARD\r\n",
                "DTSTART:19700101T000000\r\n",
                "TZOFFSETFROM:+0300\r\n",
                "TZOFFSETTO:+0300\r\n",
                "END:STANDARD\r\n",
                "END:VTIMEZONE\r\n",
                "BEGIN:VEVENT",
            ),
        )
        .replace(
            "DTSTART:20261220T090000Z",
            "DTSTART;TZID=Europe/Prague:20261220T090000",
        )
        .replace(
            "DTEND:20261220T100000Z",
            "DTEND;TZID=Europe/Prague:20261220T100000",
        );

    let calendar = CalendarResource::parse(&raw).unwrap();
    let event = calendar.single_event_input().unwrap();

    assert_eq!(event.starts_at, "2026-12-20T06:00:00.000Z");
    assert_eq!(event.ends_at, "2026-12-20T07:00:00.000Z");
    assert_eq!(calendar.serialize(), raw.as_bytes());
}

#[test]
fn maps_event_duration() {
    let raw = RESOURCE.replace("DTEND:20261220T100000Z", "DURATION:PT90M");

    let event = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(event.ends_at, "2026-12-20T10:30:00.000Z");
}

#[test]
fn rejects_end_with_duration() {
    let raw = RESOURCE.replace(
        "DTEND:20261220T100000Z",
        "DTEND:20261220T100000Z\r\nDURATION:PT1H",
    );

    assert!(
        CalendarResource::parse(&raw)
            .unwrap()
            .single_event_input()
            .is_err()
    );
}

#[test]
fn creates_timed_event() {
    let input = CalendarResource::parse(RESOURCE)
        .unwrap()
        .single_event_input()
        .unwrap();

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let calendar = create_event("new-event", input, None, stamp).unwrap();
    let raw = String::from_utf8(calendar.serialize()).unwrap();

    assert!(raw.contains("UID:new-event\r\n"));
    assert!(raw.contains("DTSTAMP:20261217T120000Z\r\n"));
    assert!(raw.contains("DTSTART:20261220T090000Z\r\n"));
    assert!(raw.contains("DTEND:20261220T100000Z\r\n"));

    assert!(
        CalendarResource::parse(&raw)
            .unwrap()
            .single_event_input()
            .is_ok()
    );
}

#[test]
fn creates_all_day_event() {
    let mut input = CalendarResource::parse(RESOURCE)
        .unwrap()
        .single_event_input()
        .unwrap();

    input.all_day = true;
    input.starts_at = "2026-12-20".into();
    input.ends_at = "2026-12-21".into();

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let calendar = create_event("all-day-event", input, None, stamp).unwrap();
    let raw = String::from_utf8(calendar.serialize()).unwrap();

    assert!(raw.contains("DTSTART;VALUE=DATE:20261220\r\n"));
    assert!(raw.contains("DTEND;VALUE=DATE:20261221\r\n"));
}

#[test]
fn preserves_escaped_event_text() {
    let mut input = CalendarResource::parse(RESOURCE)
        .unwrap()
        .single_event_input()
        .unwrap();

    let description = "Schůzka, poznámky; cesta\\domů\nATTENDEE:example";
    input.description = Some(description.into());

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let calendar = create_event("escaped-event", input, None, stamp).unwrap();
    let raw = String::from_utf8(calendar.serialize()).unwrap();

    assert!(!raw.contains("\r\nATTENDEE:"));

    let decoded = CalendarResource::parse(&raw)
        .unwrap()
        .single_event_input()
        .unwrap();

    assert_eq!(decoded.description.as_deref(), Some(description));
}

#[test]
fn rejects_uid_injection() {
    let input = CalendarResource::parse(RESOURCE)
        .unwrap()
        .single_event_input()
        .unwrap();

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();

    assert!(create_event("uid\r\nSUMMARY:injected", input, None, stamp).is_err());
}

#[test]
fn edits_only_selected_fields() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.title = "Updated meeting".into();
    input.location = Some("Ignored location".into());

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Title]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 13, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();

    let expected = RESOURCE
        .replace("SUMMARY:Meeting", "SUMMARY:Updated meeting")
        .replace("DTSTAMP:20261217T120000Z", "DTSTAMP:20261217T130000Z");

    assert_eq!(edited.serialize(), expected.as_bytes());
    assert_eq!(calendar.serialize(), RESOURCE.as_bytes());
}

#[test]
fn removes_optional_text_property() {
    let raw = RESOURCE.replace(
        "SUMMARY:Meeting\r\n",
        "SUMMARY:Meeting\r\nLOCATION:Prague\r\n",
    );

    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();
    input.location = None;

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Location]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();

    assert_eq!(edited.serialize(), RESOURCE.as_bytes());
}

#[test]
fn preserves_unchanged_resource() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();

    let change = EventChange {
        event: calendar.single_event_input().unwrap(),
        changed: None,
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 13, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();

    assert_eq!(edited.serialize(), RESOURCE.as_bytes());
}

#[test]
fn rejects_unsupported_time_edit() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.ends_at = "2026-12-20T11:00:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();

    assert!(matches!(
        calendar.edit_event(&change, stamp),
        Err(CodecError::UnsupportedEvent)
    ));
}

fn standalone_resource() -> String {
    RESOURCE
        .replace("RRULE:FREQ=WEEKLY\r\n", "")
        .replace("EXDATE:20261227T090000Z\r\n", "")
}

#[test]
fn moves_standalone_event() {
    let raw = standalone_resource();
    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.starts_at = "2026-12-21T11:00:00.000Z".into();
    input.ends_at = "2026-12-21T12:00:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();
    let event = edited.single_event_input().unwrap();
    let output = String::from_utf8(edited.serialize()).unwrap();

    assert_eq!(event.starts_at, "2026-12-21T11:00:00.000Z");
    assert_eq!(event.ends_at, "2026-12-21T12:00:00.000Z");

    assert!(output.contains("ATTENDEE:mailto:a@example.com"));
    assert!(output.contains("X-CUSTOM:preserve"));
    assert!(output.contains("BEGIN:VALARM"));

    assert_eq!(calendar.serialize(), raw.as_bytes());
}

#[test]
fn converts_event_to_all_day() {
    let raw = standalone_resource();
    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.all_day = true;
    input.starts_at = "2026-12-20".into();
    input.ends_at = "2026-12-21".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();
    let event = edited.single_event_input().unwrap();

    assert!(event.all_day);
    assert_eq!(event.starts_at, "2026-12-20");
    assert_eq!(event.ends_at, "2026-12-21");
}

#[test]
fn resizes_event_with_duration() {
    let raw = standalone_resource().replace("DTEND:20261220T100000Z", "DURATION:PT1H");

    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.ends_at = "2026-12-20T11:00:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();
    let output = String::from_utf8(edited.serialize()).unwrap();

    assert!(!output.contains("DURATION:"));
    assert!(output.contains("DTSTART:20261220T090000Z"));
    assert!(output.contains("DTEND:20261220T110000Z"));
}

fn zoned_resource() -> String {
    standalone_resource()
        .replace(
            "DTSTART:20261220T090000Z",
            "DTSTART;TZID=Europe/Prague:20261220T090000",
        )
        .replace(
            "DTEND:20261220T100000Z",
            "DTEND;TZID=Europe/Prague:20261220T100000",
        )
}

#[test]
fn moves_event_across_dst_preserving_timezone() {
    let raw = zoned_resource();
    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.starts_at = "2026-07-20T07:00:00.000Z".into();
    input.ends_at = "2026-07-20T08:00:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();
    let output = String::from_utf8(edited.serialize()).unwrap();

    assert!(output.contains("DTSTART;TZID=\"Europe/Prague\":20260720T090000"));
    assert!(output.contains("DTEND;TZID=\"Europe/Prague\":20260720T100000"));

    let event = edited.single_event_input().unwrap();

    assert_eq!(event.starts_at, "2026-07-20T07:00:00.000Z");
    assert_eq!(event.ends_at, "2026-07-20T08:00:00.000Z");
}

#[test]
fn rejects_unrepresentable_dst_fold() {
    let raw = zoned_resource();
    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.starts_at = "2026-10-25T01:30:00.000Z".into();
    input.ends_at = "2026-10-25T02:30:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();

    assert!(matches!(
        calendar.edit_event(&change, stamp),
        Err(CodecError::UnsupportedEvent)
    ));
}

#[test]
fn moves_event_using_embedded_timezone() {
    let raw = zoned_resource().replace(
        "BEGIN:VEVENT",
        concat!(
            "BEGIN:VTIMEZONE\r\n",
            "TZID:Europe/Prague\r\n",
            "BEGIN:STANDARD\r\n",
            "DTSTART:19700101T000000\r\n",
            "TZOFFSETFROM:+0300\r\n",
            "TZOFFSETTO:+0300\r\n",
            "END:STANDARD\r\n",
            "END:VTIMEZONE\r\n",
            "BEGIN:VEVENT",
        ),
    );

    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.starts_at = "2026-12-21T06:00:00.000Z".into();
    input.ends_at = "2026-12-21T07:00:00.000Z".into();

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();
    let output = String::from_utf8(edited.serialize()).unwrap();

    assert!(output.contains("DTSTART;TZID=\"Europe/Prague\":20261221T090000"));
    assert!(output.contains("TZOFFSETTO:+0300"));

    assert_eq!(
        edited.single_event_input().unwrap().starts_at,
        "2026-12-21T06:00:00.000Z"
    );
}

fn window() -> (chrono::DateTime<Utc>, chrono::DateTime<Utc>) {
    (
        Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap(),
        Utc.with_ymd_and_hms(2027, 12, 1, 0, 0, 0).unwrap(),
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

fn resource(body: &str) -> String {
    format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{body}END:VCALENDAR\r\n")
}

fn vevent(lines: &[&str]) -> String {
    format!(
        "BEGIN:VEVENT\r\nUID:series\r\n{}\r\nEND:VEVENT\r\n",
        lines.join("\r\n")
    )
}

#[test]
fn expands_exceptions_modifications_and_cancellations() {
    let raw = resource(&format!(
        "{}{}{}",
        vevent(&[
            "DTSTART;TZID=Europe/Prague:20261020T090000",
            "DURATION:PT1H",
            "RRULE:FREQ=WEEKLY;UNTIL=20261117T080000Z",
            "EXDATE;TZID=Europe/Prague:20261027T090000",
            "RDATE:20261201T120000Z",
        ]),
        vevent(&[
            "RECURRENCE-ID:20261103T080000Z",
            "DTSTART:20261104T100000Z",
            "DTEND:20261104T110000Z",
        ]),
        vevent(&[
            "RECURRENCE-ID;TZID=Europe/Prague:20261110T090000",
            "DTSTART;TZID=Europe/Prague:20261110T090000",
            "STATUS:CANCELLED",
        ]),
    ));

    let mut found = starts(&raw);
    found.sort();

    assert_eq!(
        found,
        [
            "2026-10-20T07:00:00.000Z",
            "2026-11-04T10:00:00.000Z",
            "2026-11-17T08:00:00.000Z",
            "2026-12-01T12:00:00.000Z",
        ]
    );
}

#[test]
fn expands_all_day_series() {
    let raw = resource(&vevent(&[
        "DTSTART;VALUE=DATE:20261217",
        "RRULE:FREQ=DAILY;COUNT=3",
        "EXDATE;VALUE=DATE:20261218",
    ]));

    assert_eq!(starts(&raw), ["2026-12-17", "2026-12-19"]);
}

#[test]
fn rejects_unsupported_recurrence() {
    for line in [
        "RRULE:FREQ=HOURLY",
        "RDATE;VALUE=PERIOD:20261217T090000Z/PT1H",
        "EXRULE:FREQ=DAILY",
    ] {
        let raw = resource(&vevent(&["DTSTART:20261217T090000Z", line]));
        let calendar = CalendarResource::parse(&raw).unwrap();

        assert!(
            calendar.instances(chrono_tz::UTC, window()).is_err(),
            "{line}"
        );
    }
}

#[test]
fn only_plain_events_are_editable() {
    for (line, editable) in [
        ("SUMMARY:plain", true),
        ("RRULE:FREQ=DAILY", true),
        ("ORGANIZER:mailto:a@example.com", false),
    ] {
        let raw = resource(&vevent(&["DTSTART:20261217T090000Z", line]));

        assert_eq!(
            CalendarResource::parse(&raw).unwrap().is_editable(),
            editable
        );
    }
}

#[test]
fn rejects_deeply_nested_components_before_parsing_them() {
    let raw = resource(&format!(
        "{}{}",
        "BEG\r\n IN:X-A\r\n".repeat(100_000),
        "END:X-A\r\n".repeat(100_000)
    ));

    assert!(CalendarResource::parse(&raw).is_err());
}
