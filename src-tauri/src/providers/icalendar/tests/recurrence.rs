use super::*;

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
fn until_is_read_in_the_form_of_the_series_start() {
    for (start, until, count) in [
        ("DTSTART;TZID=Europe/Prague:20261217T090000", "20261219", 3),
        (
            "DTSTART;TZID=Romance Standard Time:20261217T090000",
            "20261219T080000Z;",
            3,
        ),
        ("DTSTART;VALUE=DATE:20261217", "20261219T000000Z", 3),
    ] {
        let raw = resource(&vevent(&[
            start,
            &format!("RRULE:FREQ=DAILY;UNTIL={until}"),
        ]));
        assert_eq!(starts(&raw).len(), count, "{start} {until}");
    }
}

#[test]
fn a_range_exception_stays_unsupported() {
    let raw = resource(&format!(
        "{}{}",
        vevent(&["DTSTART:20261217T090000Z", "RRULE:FREQ=DAILY;COUNT=5"]),
        vevent(&[
            "RECURRENCE-ID;RANGE=THISANDFUTURE:20261218T090000Z",
            "DTSTART:20261218T100000Z",
        ])
    ));
    assert!(
        CalendarResource::parse(&raw)
            .unwrap()
            .instances(chrono_tz::UTC, window())
            .is_err()
    );
}
