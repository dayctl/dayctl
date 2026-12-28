use super::*;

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
