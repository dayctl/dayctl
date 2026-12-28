use std::time::Duration;

use super::ProviderErrorKind;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SyncReason {
    ResponseTooLarge,
    InvalidJson,
    InvalidHttpRequest,
    MissingEventId,
    MissingStart,
    MissingEnd,
    InvalidTimestamp,
    InvalidDateRange,
    ProviderContentLimit,
    InvalidPageToken,
    PaginationLimit,
    MissingSyncCursor,
    CursorExpired,
    CredentialRejected,
    CredentialRemovalFailed,
    PermissionDenied,
    RateLimited,
    NotFound,
    Conflict,
    ServerError,
    NetworkError,
    SeriesHasExceptions,
    UnsupportedRecurrence,
    UnsupportedResource,
    InvalidXml,
    AccountMismatch,
    PrivateAddress,
    ForbiddenAddress,
    InvalidFeed,

    RemoteChanged,
    Unavailable,
}

impl SyncReason {
    pub const fn code(self) -> &'static str {
        match self {
            Self::ResponseTooLarge => "response_too_large",
            Self::InvalidJson => "invalid_json",
            Self::InvalidHttpRequest => "invalid_http_request",
            Self::MissingEventId => "missing_event_id",
            Self::MissingStart => "missing_start",
            Self::MissingEnd => "missing_end",
            Self::InvalidTimestamp => "invalid_timestamp",
            Self::InvalidDateRange => "invalid_date_range",
            Self::ProviderContentLimit => "provider_content_limit",
            Self::InvalidPageToken => "invalid_page_token",
            Self::PaginationLimit => "pagination_limit",
            Self::MissingSyncCursor => "missing_sync_cursor",
            Self::CursorExpired => "cursor_expired",
            Self::CredentialRejected => "credential_rejected",
            Self::CredentialRemovalFailed => "credential_removal_failed",
            Self::PermissionDenied => "permission_denied",
            Self::RateLimited => "rate_limited",
            Self::NotFound => "not_found",
            Self::Conflict => "conflict",
            Self::ServerError => "server_error",
            Self::NetworkError => "network_error",
            Self::SeriesHasExceptions => "series_has_exceptions",
            Self::UnsupportedRecurrence => "unsupported_recurrence",
            Self::UnsupportedResource => "unsupported_resource",
            Self::InvalidXml => "invalid_xml",
            Self::AccountMismatch => "account_mismatch",
            Self::PrivateAddress => "private_address",
            Self::ForbiddenAddress => "forbidden_address",
            Self::InvalidFeed => "invalid_feed",
            Self::RemoteChanged => "remote_changed",
            Self::Unavailable => "unavailable",
        }
    }

    const fn stage(self) -> &'static str {
        match self {
            Self::CredentialRemovalFailed => "remove_local_credential",
            Self::ResponseTooLarge | Self::InvalidJson | Self::InvalidXml | Self::InvalidFeed => {
                "decode_response"
            }
            Self::MissingEventId | Self::MissingStart | Self::MissingEnd => "normalize_event",
            Self::InvalidTimestamp | Self::InvalidDateRange | Self::ProviderContentLimit => {
                "validate_event"
            }
            Self::InvalidPageToken | Self::PaginationLimit | Self::MissingSyncCursor => "paginate",
            _ => "http_request",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProviderError {
    pub kind: ProviderErrorKind,
    pub reason: SyncReason,
    pub status: Option<u16>,
    pub retry_after: Option<Duration>,
}

impl ProviderError {
    pub const fn new(kind: ProviderErrorKind, reason: SyncReason) -> Self {
        Self {
            kind,
            reason,
            status: None,
            retry_after: None,
        }
    }

    pub const fn malformed(reason: SyncReason) -> Self {
        Self::new(ProviderErrorKind::MalformedResponse, reason)
    }

    pub const fn retryable(self) -> bool {
        matches!(
            self.kind,
            ProviderErrorKind::Network
                | ProviderErrorKind::RateLimited
                | ProviderErrorKind::TemporarilyUnavailable
                | ProviderErrorKind::CursorExpired
        )
    }
}

pub fn log_failure(
    provider: &str,
    operation: &str,
    scope: &str,
    reference: &str,
    attempt: u32,
    error: ProviderError,
) {
    eprintln!(
        "[dayctl] {}",
        serde_json::json!({
            "provider": provider,
            "operation": operation,
            "stage": error.reason.stage(),
            "reason": error.reason.code(),
            "status": error.status,
            "retryable": error.retryable(),
            "attempt": attempt,
            "scope": scope,
            "ref": reference,
        })
    );
}
