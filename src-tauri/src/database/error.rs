use crate::commands::app_info::IpcError;
use crate::providers::{ProviderError, ProviderErrorKind};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MutationKind {
    Unsupported,
    InvalidOccurrence,
    Stale,
    Permission,
    Orphaned,
}

#[derive(Debug)]
pub enum Error {
    Mutation(MutationKind, &'static str),
    Confirmation(String),
    Invalid(&'static str),
    InvalidTask(&'static str),
    TaskNotFound,
    Backup,
    InvalidRange(&'static str),
    NotFound,
    Conflict,
    Busy,
    UnsupportedSchema,
    IncompatibleSchema,
    Storage,
    Provider(ProviderError),
}

pub type Result<T> = std::result::Result<T, Error>;

impl From<rusqlite::Error> for Error {
    fn from(_: rusqlite::Error) -> Self {
        Self::Storage
    }
}

impl From<crate::recurrence::Error> for Error {
    fn from(error: crate::recurrence::Error) -> Self {
        use crate::recurrence::Error::{Invalid, Limit, Unsupported};
        match error {
            Invalid(message) | Unsupported(message) | Limit(message) => Self::Invalid(message),
        }
    }
}

impl From<std::io::Error> for Error {
    fn from(_: std::io::Error) -> Self {
        Self::Storage
    }
}

impl From<Error> for IpcError {
    fn from(error: Error) -> Self {
        Self::from(&error)
    }
}

impl From<&Error> for IpcError {
    fn from(error: &Error) -> Self {
        let mut detail = None;
        let (code, message) = match error {
            Error::Confirmation(token) => {
                detail = Some(token.clone());
                (
                    "EXCEPTIONS_ORPHANED",
                    "This change would remove changed or cancelled occurrences.",
                )
            }
            Error::Mutation(kind, message) => (
                match kind {
                    MutationKind::Unsupported => "RECURRENCE_UNSUPPORTED",
                    MutationKind::InvalidOccurrence => "OCCURRENCE_INVALID",
                    MutationKind::Stale => "OCCURRENCE_STALE",
                    MutationKind::Permission => "RECURRENCE_PERMISSION",
                    MutationKind::Orphaned => "EXCEPTIONS_ORPHANED",
                },
                *message,
            ),
            Error::InvalidRange(message) => ("INVALID_RANGE", *message),
            Error::Invalid(message) => ("INVALID_EVENT", *message),
            Error::InvalidTask(message) => ("INVALID_TASK", *message),
            Error::TaskNotFound => ("TASK_NOT_FOUND", "This task no longer exists."),
            Error::Backup => (
                "BACKUP_FAILED",
                "dayctl could not back up its database before the update. Free some disk space and try again. Nothing was changed.",
            ),
            Error::NotFound => ("EVENT_NOT_FOUND", "This event no longer exists."),
            Error::Conflict => (
                "SYNC_CONFLICT",
                "This conflict changed. Review the latest versions.",
            ),
            Error::Busy => (
                "SYNC_BUSY",
                "Synchronization is active. Try resolving this conflict again.",
            ),
            Error::UnsupportedSchema => (
                "UNSUPPORTED_SCHEMA",
                "The event database was created by a newer version of dayctl.",
            ),
            Error::IncompatibleSchema => (
                "STORAGE_INCOMPATIBLE",
                "The event database does not match this version of dayctl. It was not changed.",
            ),
            Error::Storage => ("STORAGE_FAILED", "Unable to access the event database."),
            Error::Provider(error) => match error.kind {
                ProviderErrorKind::Rejected => (
                    "PROVIDER_REJECTED",
                    "The calendar provider rejected the request.",
                ),
                ProviderErrorKind::Authentication => (
                    "PROVIDER_AUTH",
                    "Reconnect this calendar account to continue.",
                ),
                ProviderErrorKind::Permission => (
                    "PROVIDER_PERMISSION",
                    "The calendar provider denied access.",
                ),
                ProviderErrorKind::RateLimited => (
                    "PROVIDER_RATE_LIMIT",
                    "The calendar provider is rate limited. Try again later.",
                ),
                ProviderErrorKind::CursorExpired => (
                    "PROVIDER_CURSOR_EXPIRED",
                    "The calendar is being synchronized again.",
                ),
                ProviderErrorKind::MissingResource => (
                    "PROVIDER_NOT_FOUND",
                    "The remote calendar resource is unavailable.",
                ),
                ProviderErrorKind::Conflict => (
                    "PROVIDER_CONFLICT",
                    "The remote event changed. Review the conflict.",
                ),
                ProviderErrorKind::MalformedResponse => (
                    "PROVIDER_INVALID_RESPONSE",
                    "The calendar provider returned invalid data.",
                ),
                ProviderErrorKind::Network | ProviderErrorKind::TemporarilyUnavailable => (
                    "PROVIDER_UNAVAILABLE",
                    "The calendar provider is temporarily unavailable.",
                ),
                ProviderErrorKind::Account | ProviderErrorKind::Unavailable => (
                    "PROVIDER_UNAVAILABLE",
                    "This calendar provider is unavailable.",
                ),
            },
        };

        Self {
            code: code.to_owned(),
            message: message.to_owned(),
            detail,
        }
    }
}
