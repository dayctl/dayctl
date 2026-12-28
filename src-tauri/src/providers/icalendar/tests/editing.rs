use super::*;

#[test]
fn edits_only_selected_fields() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.title = "Updated meeting".into();
    input.location = Some("Ignored location".into());

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Title]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 13, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();

    let expected = RESOURCE
        .replace("SUMMARY:Meeting", "SUMMARY:Updated meeting")
        .replace("DTSTAMP:20261217T120000Z", "DTSTAMP:20261217T130000Z");

    assert_eq!(edited.serialize(), expected.as_bytes());
    assert_eq!(calendar.serialize(), RESOURCE.as_bytes());
}

#[test]
fn removes_optional_text_property() {
    let raw = RESOURCE.replace(
        "SUMMARY:Meeting\r\n",
        "SUMMARY:Meeting\r\nLOCATION:Prague\r\n",
    );

    let calendar = CalendarResource::parse(&raw).unwrap();
    let mut input = calendar.single_event_input().unwrap();
    input.location = None;

    let change = EventChange {
        event: input,
        changed: Some(vec![EventField::Location]),
        recurrence: None,
    };

    let stamp = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
    let edited = calendar.edit_event(&change, stamp).unwrap();

    assert_eq!(edited.serialize(), RESOURCE.as_bytes());
}

#[test]
fn rejects_unsupported_time_edit() {
    let calendar = CalendarResource::parse(RESOURCE).unwrap();
    let mut input = calendar.single_event_input().unwrap();

    input.ends_at = "2026-12-20T11:00:00.000Z".into();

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
