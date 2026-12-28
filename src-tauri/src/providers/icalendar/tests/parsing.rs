use super::*;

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

#[test]
fn accepts_harmless_date_variants() {
    for (start, end, expected) in [
        (
            "DTSTART;X-VOBJ-FLOATINGTIME-ALLOWED=TRUE;TZID=Europe/Prague:20261220T090000",
            "DTEND;TZID=Europe/Prague:20261220T100000",
            "2026-12-20T08:00:00.000Z",
        ),
        (
            "DTSTART;TZID=Central Europe Standard Time:20261220T090000",
            "DURATION;X-A=1:PT1H",
            "2026-12-20T08:00:00.000Z",
        ),
        (
            "DTSTART;TZID=Europe/Prague:20261220T090000Z",
            "DTEND:20261220T100000Z",
            "2026-12-20T09:00:00.000Z",
        ),
        ("DTSTART:20261220", "DTEND:20261220", "2026-12-20"),
        (
            "DTSTART;VALUE=DATE;TZID=Europe/Prague:20261220",
            "DTEND;VALUE=DATE:20261221",
            "2026-12-20",
        ),
    ] {
        assert_eq!(
            starts(&resource(&vevent(&[start, end]))),
            [expected],
            "{start}"
        );
    }
}
