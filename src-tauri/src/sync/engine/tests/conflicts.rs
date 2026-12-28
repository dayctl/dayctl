#[test]
fn conflict_revalidation_requires_the_inspected_remote_etag() {
    let record = super::super::super::conflicts::ConflictRecord {
        id: "conflict".to_owned(),
        account_id: "account".to_owned(),
        calendar_id: "calendar".to_owned(),
        event_id: "event".to_owned(),
        revision: "revision".to_owned(),
        event_updated_at: "updated".to_owned(),
        remote_etag: Some("etag-1".to_owned()),
        remote_value: Some(r#"{"id":"remote","etag":"etag-1","status":"confirmed"}"#.to_owned()),
        provider_calendar_id: "provider-calendar".to_owned(),
        provider: crate::providers::ProviderId::Google,
        access_level: "writer".to_owned(),
        account_status: "connected".to_owned(),
        provider_event_id: Some("remote".to_owned()),
        outbox_id: None,
        resolution_status: "open".to_owned(),
    };
    let current = crate::sync::repository::RemoteEvent {
        provider_event_id: "remote".to_owned(),
        etag: Some("etag-2".to_owned()),
        payload: String::new(),
        recurrence: None,
        content: None,
        deleted: false,
        created_at: None,
        updated_at: None,
    };
    assert!(!super::remote_matches(&record, Some(&current)).unwrap());
    let blank = crate::sync::repository::RemoteEvent {
        etag: Some("  ".to_owned()),
        ..current.clone()
    };
    let mut blank_record = record.clone();
    blank_record.remote_etag = Some("  ".to_owned());
    assert!(!super::remote_matches(&blank_record, Some(&blank)).unwrap());
    let unchanged = crate::sync::repository::RemoteEvent {
        etag: record.remote_etag.clone(),
        ..current
    };
    assert!(super::remote_matches(&record, Some(&unchanged)).unwrap());
    assert!(!super::remote_matches(&record, None).unwrap());
}
