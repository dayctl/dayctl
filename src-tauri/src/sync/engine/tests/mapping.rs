use super::fixtures::{map_event, map_range};
use super::*;

#[test]
fn maps_all_day_timed_cancelled_and_recurring_provider_events() {
    let all_day: GoogleEvent = serde_json::from_value(json!({
        "id": "all-day", "status": "confirmed", "summary": "Trip",
        "start": {"date": "2026-12-07"}, "end": {"date": "2026-12-09"},
        "recurrence": ["RRULE:FREQ=DAILY;COUNT=3"]
    }))
    .unwrap();
    let mapped = map_event(all_day, false).unwrap();
    assert!(mapped.content.unwrap().all_day);
    assert_eq!(
        mapped.recurrence.as_deref(),
        Some("[\"RRULE:FREQ=DAILY;COUNT=3\"]")
    );

    let cancelled: GoogleEvent =
        serde_json::from_value(json!({"id":"gone","status":"cancelled"})).unwrap();
    assert!(map_event(cancelled, false).unwrap().content.is_none());

    let start = GoogleEventDateTime {
        date: None,
        date_time: Some("2026-12-07T09:00:00+01:00".into()),
        time_zone: Some("Europe/Prague".into()),
        extra: Default::default(),
    };
    let end = GoogleEventDateTime {
        date: None,
        date_time: Some("2026-12-07T10:00:00+01:00".into()),
        time_zone: Some("Europe/Prague".into()),
        extra: Default::default(),
    };
    assert_eq!(
        map_range(&start, &end).unwrap(),
        (
            false,
            "2026-12-07T08:00:00.000Z".into(),
            "2026-12-07T09:00:00.000Z".into()
        )
    );
}
