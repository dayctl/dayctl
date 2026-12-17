use chrono::{TimeZone, Utc};

use super::{CalendarResource, Instance, create_event};
use crate::events::model::EventInput;
use crate::providers::mutation::{EventChange, NewRecurrence};

fn calendar(body: &str) -> String {
    format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n{body}END:VCALENDAR\r\n")
}

fn event(lines: &[&str]) -> String {
    format!(
        "BEGIN:VEVENT\r\nUID:series\r\n{}\r\nEND:VEVENT\r\n",
        lines.join("\r\n")
    )
}

fn expand(raw: &str) -> Vec<Instance> {
    let window = (
        Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap(),
        Utc.with_ymd_and_hms(2027, 6, 1, 0, 0, 0).unwrap(),
    );
    CalendarResource::parse(raw)
        .unwrap()
        .instances(chrono_tz::UTC, window)
        .unwrap()
}

fn times(found: &[Instance]) -> Vec<(&str, &str)> {
    found
        .iter()
        .map(|item| (item.input.starts_at.as_str(), item.input.ends_at.as_str()))
        .collect()
}

fn input(title: &str, starts_at: &str, ends_at: &str) -> EventInput {
    EventInput {
        calendar_id: None,
        title: title.to_owned(),
        all_day: false,
        starts_at: starts_at.to_owned(),
        ends_at: ends_at.to_owned(),
        location: None,
        description: None,
    }
}

fn change(event: EventInput) -> EventChange {
    EventChange {
        event,
        changed: None,
        recurrence: None,
    }
}

fn daily() -> String {
    calendar(&event(&[
        "DTSTART:20261217T090000Z",
        "DTEND:20261217T100000Z",
        "SUMMARY:Daily",
        "RRULE:FREQ=DAILY;COUNT=3",
        "X-KEEP:yes",
    ]))
}

#[test]
fn a_nominal_day_follows_the_clock_across_a_time_change() {
    let found = expand(&calendar(&event(&[
        "DTSTART;TZID=Europe/Prague:20261023T120000",
        "DURATION:P1D",
        "RRULE:FREQ=DAILY;COUNT=2",
    ])));

    assert_eq!(
        times(&found),
        [
            ("2026-10-23T10:00:00.000Z", "2026-10-24T10:00:00.000Z"),
            ("2026-10-24T10:00:00.000Z", "2026-10-25T11:00:00.000Z"),
        ]
    );
}

#[test]
fn a_created_series_keeps_its_wall_time_through_its_own_time_zone_definition() {
    for zone in [
        "Europe/Prague",
        "America/Los_Angeles",
        "Australia/Sydney",
        "Asia/Tokyo",
    ] {
        let recurrence = NewRecurrence {
            rules: vec!["RRULE:FREQ=MONTHLY;COUNT=12".to_owned()],
            time_zone: zone.to_owned(),
        };
        let raw = create_event(
            "series",
            input(
                "New",
                "2026-01-15T12:00:00.000Z",
                "2026-01-15T13:00:00.000Z",
            ),
            Some(&recurrence),
            Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap(),
        )
        .unwrap()
        .serialize();
        let raw = String::from_utf8(raw).unwrap();
        assert!(raw.contains("BEGIN:VTIMEZONE"), "{zone}");

        let tz: chrono_tz::Tz = zone.parse().unwrap();
        let clocks: std::collections::HashSet<_> = expand(&raw)
            .iter()
            .map(|item| {
                chrono::DateTime::parse_from_rfc3339(&item.input.starts_at)
                    .unwrap()
                    .with_timezone(&tz)
                    .time()
            })
            .collect();
        assert_eq!(clocks.len(), 1, "{zone}");
    }
}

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
