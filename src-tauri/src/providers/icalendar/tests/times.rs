mod zones;

use super::*;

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
