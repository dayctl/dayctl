use std::io::Read;
use std::time::Duration;

use reqwest::blocking::Response;
use reqwest::header::RETRY_AFTER;
use serde_json::Value;

use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

#[derive(Debug)]
pub struct GoogleApiError {
    pub status: Option<u16>,
    pub reason: Option<String>,
    pub retry_after: Option<Duration>,
}

pub(super) fn decode_error(response: Response) -> GoogleApiError {
    let status = response.status().as_u16();
    let retry_after = response
        .headers()
        .get(RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| {
            value
                .parse::<u64>()
                .ok()
                .map(Duration::from_secs)
                .or_else(|| {
                    time::OffsetDateTime::parse(
                        value,
                        &time::format_description::well_known::Rfc2822,
                    )
                    .ok()
                    .map(|when| {
                        Duration::from_secs(
                            when.unix_timestamp()
                                .saturating_sub(time::OffsetDateTime::now_utc().unix_timestamp())
                                .max(0) as u64,
                        )
                    })
                })
        });
    let mut body = Vec::new();
    let _ = response.take(64 * 1024).read_to_end(&mut body);
    let reason = serde_json::from_slice::<Value>(&body)
        .ok()
        .and_then(|value| {
            value["error"]["errors"][0]["reason"]
                .as_str()
                .map(str::to_owned)
        });
    GoogleApiError {
        status: Some(status),
        reason,
        retry_after,
    }
}

pub(in crate::providers::google) fn provider_error(error: GoogleApiError) -> ProviderError {
    use ProviderErrorKind as Kind;
    let (kind, reason) = match (error.status, error.reason.as_deref()) {
        (_, Some("responseTooLarge")) => (Kind::MalformedResponse, SyncReason::ResponseTooLarge),
        (_, Some("invalidProviderResponse")) => (Kind::MalformedResponse, SyncReason::InvalidJson),
        (None, _) => (Kind::Network, SyncReason::NetworkError),
        (_, Some("remoteChanged")) => (Kind::Conflict, SyncReason::RemoteChanged),
        (_, Some("seriesHasExceptions")) => (Kind::Rejected, SyncReason::SeriesHasExceptions),
        (_, Some("unsupportedRecurrence")) => (Kind::Rejected, SyncReason::UnsupportedRecurrence),
        (Some(401), _) => (Kind::Authentication, SyncReason::CredentialRejected),
        (Some(403), Some("rateLimitExceeded" | "userRateLimitExceeded" | "quotaExceeded"))
        | (Some(429), _) => (Kind::RateLimited, SyncReason::RateLimited),
        (Some(403), _) => (Kind::Permission, SyncReason::PermissionDenied),
        (Some(404), _) | (Some(410), Some("deleted")) => {
            (Kind::MissingResource, SyncReason::NotFound)
        }
        (Some(410), _) => (Kind::CursorExpired, SyncReason::CursorExpired),
        (Some(409 | 412), _) => (Kind::Conflict, SyncReason::Conflict),
        (Some(500..=599), _) => (Kind::Network, SyncReason::ServerError),
        _ => (Kind::Rejected, SyncReason::InvalidHttpRequest),
    };
    ProviderError {
        kind,
        reason,
        status: error.status,
        retry_after: error.retry_after,
    }
}

impl GoogleApiError {
    pub(in crate::providers) fn refused(status: u16, reason: &str) -> Self {
        Self {
            status: Some(status),
            reason: Some(reason.into()),
            retry_after: None,
        }
    }
    pub(super) fn is_oversized(&self) -> bool {
        self.reason.as_deref() == Some("responseTooLarge")
    }
    pub(in crate::providers) fn transport() -> Self {
        Self {
            status: None,
            reason: None,
            retry_after: None,
        }
    }
    pub(super) fn invalid() -> Self {
        Self {
            status: Some(400),
            reason: Some("invalidRequest".into()),
            retry_after: None,
        }
    }
    pub(super) fn malformed() -> Self {
        Self {
            status: None,
            reason: Some("invalidProviderResponse".into()),
            retry_after: None,
        }
    }
    pub(super) fn oversized() -> Self {
        Self {
            status: None,
            reason: Some("responseTooLarge".into()),
            retry_after: None,
        }
    }
}
