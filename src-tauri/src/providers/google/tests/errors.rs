use super::fixtures::stub;
use crate::providers::google::{GoogleApiError, provider_error};
use crate::providers::{ProviderErrorKind, SyncReason};

#[test]
fn http_failures_are_classified_by_status_and_reason() {
    use ProviderErrorKind as Kind;
    for (status, reason, kind) in [
        (400, "badRequest", Kind::Rejected),
        (401, "authError", Kind::Authentication),
        (403, "forbidden", Kind::Permission),
        (403, "rateLimitExceeded", Kind::RateLimited),
        (403, "quotaExceeded", Kind::RateLimited),
        (404, "notFound", Kind::MissingResource),
        (409, "duplicate", Kind::Conflict),
        (410, "fullSyncRequired", Kind::CursorExpired),
        (410, "deleted", Kind::MissingResource),
        (412, "conditionNotMet", Kind::Conflict),
        (429, "rateLimitExceeded", Kind::RateLimited),
        (500, "backendError", Kind::Network),
        (502, "", Kind::Network),
        (503, "", Kind::Network),
    ] {
        let mapped = provider_error(GoogleApiError::refused(status, reason));
        assert_eq!(mapped.kind, kind, "{status} {reason}");
    }
    let (api, handle) = stub(vec![("events", 200, "<html>".into())]);
    let error = provider_error(api.list_events_page("t", "work", None, None).unwrap_err());
    assert_eq!(
        (error.kind, error.reason),
        (Kind::MalformedResponse, SyncReason::InvalidJson)
    );
    handle.join().unwrap();
}
