use std::time::Duration;

use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

pub(super) fn invalid_request() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::InvalidHttpRequest)
}

pub(in crate::providers) fn network_error() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Network, SyncReason::NetworkError)
}

pub(in crate::providers) fn http_error(
    status: u16,
    retry_after: Option<Duration>,
) -> ProviderError {
    use ProviderErrorKind as Kind;

    let (kind, reason) = match status {
        401 => (Kind::Authentication, SyncReason::CredentialRejected),
        403 => (Kind::Permission, SyncReason::PermissionDenied),
        404 | 410 => (Kind::MissingResource, SyncReason::NotFound),
        409 | 412 => (Kind::Conflict, SyncReason::Conflict),
        408 | 423 => (Kind::TemporarilyUnavailable, SyncReason::NetworkError),
        429 => (Kind::RateLimited, SyncReason::RateLimited),
        500..=599 => (Kind::Network, SyncReason::ServerError),
        _ => (Kind::Rejected, SyncReason::InvalidHttpRequest),
    };

    ProviderError {
        kind,
        reason,
        status: Some(status),
        retry_after,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_http_statuses() {
        use ProviderErrorKind as Kind;

        for (status, expected) in [
            (401, Kind::Authentication),
            (403, Kind::Permission),
            (404, Kind::MissingResource),
            (409, Kind::Conflict),
            (410, Kind::MissingResource),
            (412, Kind::Conflict),
            (423, Kind::TemporarilyUnavailable),
            (429, Kind::RateLimited),
            (503, Kind::Network),
        ] {
            let error = http_error(status, None);

            assert_eq!(error.kind, expected);
            assert_eq!(error.status, Some(status));
        }
    }

    #[test]
    fn preserves_retry_after() {
        let delay = Duration::from_secs(120);
        let error = http_error(429, Some(delay));

        assert_eq!(error.retry_after, Some(delay));
        assert!(error.retryable());
    }
}
