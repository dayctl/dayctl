use crate::events::model::EventInput;
use crate::providers::google::reconciliation::reconcile;
use crate::providers::google::{GoogleEvent, GoogleEventDateTime};
use crate::providers::{EventChange, NewRecurrence};

#[test]
fn recurrence_reconciliation_requires_the_intended_time_zone() {
    let recurrence = NewRecurrence {
        rules: vec!["RRULE:FREQ=WEEKLY".to_owned()],
        time_zone: "Europe/Prague".to_owned(),
    };
    let change = EventChange {
        event: EventInput {
            title: "Series".to_owned(),
            all_day: false,
            starts_at: "2026-12-07T08:00:00.000Z".to_owned(),
            ends_at: "2026-12-07T09:00:00.000Z".to_owned(),
            ..EventInput::default()
        },
        changed: None,
        recurrence: Some(recurrence),
    };
    let event = |time_zone: &str| {
        let mut extra = serde_json::Map::new();
        extra.insert(
            "extendedProperties".to_owned(),
            serde_json::json!({"private": {"yelloweyCreate": "series"}}),
        );
        GoogleEvent {
            id: "series".to_owned(),
            status: Some("confirmed".to_owned()),
            etag: Some("etag".to_owned()),
            summary: Some("Series".to_owned()),
            description: None,
            location: None,
            start: Some(GoogleEventDateTime {
                date: None,
                date_time: Some("2026-12-07T09:00:00+01:00".to_owned()),
                time_zone: Some(time_zone.to_owned()),
                extra: Default::default(),
            }),
            end: Some(GoogleEventDateTime {
                date: None,
                date_time: Some("2026-12-07T10:00:00+01:00".to_owned()),
                time_zone: Some(time_zone.to_owned()),
                extra: Default::default(),
            }),
            recurrence: Some(vec!["RRULE:FREQ=WEEKLY".to_owned()]),
            recurring_event_id: None,
            original_start_time: None,
            created: None,
            updated: None,
            extra,
        }
    };

    assert!(reconcile(&event("UTC"), "series", &change, Some(&change), true).is_none());
    assert_eq!(
        reconcile(
            &event("Europe/Prague"),
            "series",
            &change,
            Some(&change),
            true,
        ),
        Some(None)
    );
}

#[test]
fn empty_etag_cannot_authorize_recovery_patch() {
    let recurrence = NewRecurrence {
        rules: vec!["RRULE:FREQ=WEEKLY".to_owned()],
        time_zone: "Europe/Prague".to_owned(),
    };
    let sent = EventChange {
        event: EventInput {
            title: "Series".to_owned(),
            all_day: false,
            starts_at: "2026-12-07T08:00:00.000Z".to_owned(),
            ends_at: "2026-12-07T09:00:00.000Z".to_owned(),
            ..EventInput::default()
        },
        changed: None,
        recurrence: Some(recurrence.clone()),
    };
    let mut desired = sent.clone();
    desired.event.title = "Updated series".to_owned();
    let mut extra = serde_json::Map::new();
    extra.insert(
        "extendedProperties".to_owned(),
        serde_json::json!({"private": {"yelloweyCreate": "series"}}),
    );
    let event = GoogleEvent {
        id: "series".to_owned(),
        status: Some("confirmed".to_owned()),
        etag: Some("   ".to_owned()),
        summary: Some("Series".to_owned()),
        description: None,
        location: None,
        start: Some(GoogleEventDateTime {
            date: None,
            date_time: Some("2026-12-07T09:00:00+01:00".to_owned()),
            time_zone: Some("Europe/Prague".to_owned()),
            extra: Default::default(),
        }),
        end: Some(GoogleEventDateTime {
            date: None,
            date_time: Some("2026-12-07T10:00:00+01:00".to_owned()),
            time_zone: Some("Europe/Prague".to_owned()),
            extra: Default::default(),
        }),
        recurrence: Some(recurrence.rules),
        recurring_event_id: None,
        original_start_time: None,
        created: None,
        updated: None,
        extra,
    };

    assert!(reconcile(&event, "series", &desired, Some(&sent), true).is_none());
}
