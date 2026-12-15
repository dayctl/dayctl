use crate::providers::google::{GoogleApi, GoogleProvider};
use crate::providers::google_split::Session;
use crate::providers::{
    CalendarProvider, ProviderCredential, SeriesChange, SeriesOperation, SeriesScope, SyncReason,
};

#[test]
fn following_series_operations_are_rejected_before_provider_requests() {
    let api = GoogleApi::with_base_url("https://example.test/calendar/v3/", false).unwrap();
    let provider = GoogleProvider::with_api(api, None);
    let mut credential = ProviderCredential::new("account", "subject", "token".to_owned());
    let series = SeriesChange {
        scope: SeriesScope::Following,
        previous_starts_at: "20261214T090000".to_owned(),
        rules: None,
    };
    let operation = SeriesOperation {
        calendar_id: "calendar",
        instance_id: "event",
        change: None,
        series: &series,
        if_match: "etag",
        idempotency_key: "operation",
        progress: None,
    };
    let mut saved = false;

    let error = provider
        .change_series(&mut credential, operation, &mut |_| {
            saved = true;
            true
        })
        .unwrap_err();

    assert_eq!(error.reason, SyncReason::UnsupportedRecurrence);
    assert!(!saved);
}

#[test]
fn blank_etags_are_rejected_before_conditional_series_writes() {
    let api = GoogleApi::with_base_url("https://example.test/calendar/v3/", false).unwrap();
    let session = Session {
        api: &api,
        token: "token",
        calendar_id: "calendar",
    };

    assert_eq!(
        session
            .patch("event", Some("  "), &serde_json::json!({}))
            .unwrap_err()
            .status,
        Some(409)
    );
    assert_eq!(
        session.delete("event", Some("")).unwrap_err().status,
        Some(409)
    );
}
