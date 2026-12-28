use super::super::repository::{self, SyncTarget};
use crate::database::{Database, Error};
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason, log_failure};

pub(super) fn provider_error(error: ProviderError) -> Error {
    Error::Provider(error)
}

pub(super) fn pull_failure(reason: SyncReason) -> Error {
    Error::Provider(ProviderError::malformed(reason))
}

pub(super) fn is_rejected_credential(error: &Error) -> bool {
    matches!(error, Error::Provider(error) if error.kind == ProviderErrorKind::Authentication)
}

pub(super) fn lost_access(error: &Error) -> bool {
    matches!(
        error,
        Error::Provider(error) if matches!(
            error.kind,
            ProviderErrorKind::Permission | ProviderErrorKind::MissingResource
        )
    )
}

pub(super) fn is_account_wide(error: &Error) -> bool {
    matches!(
        error,
        Error::Provider(error) if matches!(
            error.kind,
            ProviderErrorKind::Authentication
                | ProviderErrorKind::RateLimited
                | ProviderErrorKind::TemporarilyUnavailable
        )
    )
}

pub(super) fn record_target_error(
    database: &Database,
    target: &SyncTarget,
    operation: &str,
    error: &Error,
) -> bool {
    let code = match error {
        Error::Invalid(message) => *message,
        Error::Provider(error) => {
            log_failure(
                target.provider.as_str(),
                operation,
                "calendar",
                &target.calendar_id,
                1,
                *error,
            );
            error.reason.code()
        }
        _ => "Calendar synchronization failed.",
    };
    let saved = database
        .with(|connection| repository::record_error(connection, target, code))
        .is_ok();
    if !saved {
        eprintln!("[dayctl] sync status could not be saved");
    }
    saved
}
