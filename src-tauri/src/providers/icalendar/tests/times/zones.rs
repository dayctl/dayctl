use super::*;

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
