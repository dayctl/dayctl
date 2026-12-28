use super::*;

#[test]
fn one_occurrence_is_overridden_and_removed_without_touching_the_others() {
    let raw = daily();
    let stamp = Utc.with_ymd_and_hms(2026, 12, 1, 0, 0, 0).unwrap();
    let edited = CalendarResource::parse(&raw)
        .unwrap()
        .edit_occurrence(
            "20261218",
            chrono_tz::UTC,
            &change(input(
                "Moved",
                "2026-12-18T15:00:00.000Z",
                "2026-12-18T16:00:00.000Z",
            )),
            stamp,
        )
        .unwrap()
        .serialize();
    let edited = String::from_utf8(edited).unwrap();
    let removed = CalendarResource::parse(&edited)
        .unwrap()
        .remove_occurrence("20261219", chrono_tz::UTC, stamp)
        .unwrap()
        .serialize();
    let found = expand(&String::from_utf8(removed).unwrap());

    let mut titles: Vec<_> = found
        .iter()
        .map(|item| (item.position.as_deref().unwrap(), item.input.title.as_str()))
        .collect();
    titles.sort_unstable();
    assert_eq!(titles, [("20261217", "Daily"), ("20261218", "Moved")]);
}

#[test]
fn moving_a_series_keeps_its_exceptions_and_unknown_properties() {
    let raw = calendar(
        &(event(&[
            "DTSTART:20261217T090000Z",
            "DTEND:20261217T100000Z",
            "SUMMARY:Daily",
            "RRULE:FREQ=DAILY;COUNT=4",
            "EXDATE:20261218T090000Z",
            "X-KEEP:yes",
        ]) + &event(&[
            "RECURRENCE-ID:20261219T090000Z",
            "DTSTART:20261219T200000Z",
            "DTEND:20261219T210000Z",
            "SUMMARY:Late",
        ])),
    );
    let moved = CalendarResource::parse(&raw)
        .unwrap()
        .edit_series(
            chrono_tz::UTC,
            &change(input(
                "Renamed",
                "2026-12-20T11:00:00.000Z",
                "2026-12-20T12:00:00.000Z",
            )),
            "2026-12-20T09:00:00.000Z",
            None,
            Utc.with_ymd_and_hms(2026, 12, 1, 0, 0, 0).unwrap(),
        )
        .unwrap()
        .serialize();
    let moved = String::from_utf8(moved).unwrap();
    let mut found = expand(&moved);
    found.sort_by(|left, right| left.input.starts_at.cmp(&right.input.starts_at));

    assert!(moved.contains("X-KEEP:yes") && moved.contains("EXDATE:20261218T110000Z"));
    let summary: Vec<_> = found
        .iter()
        .map(|item| (item.input.title.as_str(), item.input.starts_at.as_str()))
        .collect();
    assert_eq!(
        summary,
        [
            ("Renamed", "2026-12-17T11:00:00.000Z"),
            ("Late", "2026-12-19T20:00:00.000Z"),
            ("Renamed", "2026-12-20T11:00:00.000Z"),
        ]
    );
}

#[test]
fn a_rule_change_that_would_strand_an_edited_occurrence_is_refused() {
    let raw = daily().replace(
        "END:VCALENDAR",
        &format!(
            "{}END:VCALENDAR",
            event(&[
                "RECURRENCE-ID:20261219T090000Z",
                "DTSTART:20261219T130000Z",
                "DTEND:20261219T140000Z",
                "SUMMARY:Moved",
            ])
        ),
    );
    let resource = CalendarResource::parse(&raw).unwrap();
    let apply = |rule: &str| {
        resource.edit_series(
            chrono_tz::UTC,
            &change(input(
                "Daily",
                "2026-12-17T09:00:00.000Z",
                "2026-12-17T10:00:00.000Z",
            )),
            "2026-12-17T09:00:00.000Z",
            Some(&[rule.to_owned()]),
            Utc::now(),
        )
    };

    assert!(apply("RRULE:FREQ=DAILY;COUNT=2").is_err());
    assert!(apply("RRULE:FREQ=WEEKLY;COUNT=3").is_err());
    assert!(apply("RRULE:FREQ=DAILY;COUNT=5").is_ok());
}
