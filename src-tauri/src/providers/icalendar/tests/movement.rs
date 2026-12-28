use super::*;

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
