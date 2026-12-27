use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

use super::diagnostics::{ProviderError, SyncReason};
use super::mutation::{EventChange, SeriesOperation, StoredMutationV1};
use crate::calendars::model::AccessLevel;
use crate::events::model::EventInput;

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderId {
    Google,
    Caldav,
}

impl ProviderId {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Caldav => "caldav",
        }
    }
}

impl FromStr for ProviderId {
    type Err = UnknownProvider;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "google" => Ok(Self::Google),
            "caldav" => Ok(Self::Caldav),
            _ => Err(UnknownProvider),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct UnknownProvider;

impl fmt::Display for UnknownProvider {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("unknown calendar provider")
    }
}

impl std::error::Error for UnknownProvider {}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProviderAccountIdentity {
    pub account_id: String,
    pub provider: ProviderId,
    pub subject: String,
    pub authority: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CredentialPurpose {
    OAuthRefreshToken,
    AppPassword,
}

#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct ProviderCredentialIdentity {
    pub account_id: String,
    pub provider: ProviderId,
    pub authority: Option<String>,
    pub subject: String,
    pub purpose: CredentialPurpose,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCapabilities {
    pub calendar_discovery: bool,
    pub incremental_sync: bool,
    pub conditional_updates: bool,
    pub conditional_deletes: bool,
    pub idempotent_creation: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderAvailability {
    pub available: bool,
    pub reason: Option<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub provider: ProviderId,
    pub availability: ProviderAvailability,
    pub capabilities: ProviderCapabilities,
}

#[derive(Clone)]
pub struct ProviderCredential {
    account_id: String,
    subject: String,
    secret: String,
    server: String,
}

impl ProviderCredential {
    pub(crate) fn new(account_id: &str, subject: &str, secret: String) -> Self {
        Self {
            account_id: account_id.to_owned(),
            subject: subject.to_owned(),
            secret,
            server: String::new(),
        }
    }

    pub(crate) fn with_server(mut self, server: &str) -> Self {
        server.clone_into(&mut self.server);
        self
    }
    pub(crate) fn server(&self) -> &str {
        &self.server
    }
    pub(crate) fn secret(&self) -> &str {
        &self.secret
    }
    pub(crate) fn set_secret(&mut self, secret: String) {
        self.secret = secret;
    }
    pub(crate) fn account_id(&self) -> &str {
        &self.account_id
    }
    pub(crate) fn subject(&self) -> &str {
        &self.subject
    }
}

impl fmt::Debug for ProviderCredential {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("ProviderCredential([REDACTED])")
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProviderCalendar {
    pub provider_calendar_id: String,
    pub name: String,
    pub access_level: AccessLevel,
    pub color: Option<String>,
    pub rename_scope: Option<crate::calendars::model::RenameScope>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SyncCursor(pub String);

#[derive(Clone, Debug)]
pub struct ProviderEvent {
    pub provider_event_id: String,
    pub etag: Option<String>,
    pub provider_payload: String,
    pub event: Option<EventInput>,
    pub deleted: bool,
    pub recurrence: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Clone, Debug)]
pub struct SyncPage {
    pub events: Vec<ProviderEvent>,
    pub next_page: Option<String>,
    pub next_cursor: Option<SyncCursor>,
    pub default_reminders: Option<String>,

    pub rejected: Vec<SyncReason>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProviderErrorKind {
    Account,
    Authentication,
    Permission,
    RateLimited,
    CursorExpired,
    MissingResource,
    Conflict,
    Rejected,
    MalformedResponse,
    Network,
    TemporarilyUnavailable,
    Unavailable,
}

pub trait CalendarProvider: Send + Sync {
    fn id(&self) -> ProviderId;
    fn availability(&self) -> ProviderAvailability;
    fn capabilities(&self) -> ProviderCapabilities;
    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied_credential: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError>;
    fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError>;
    fn move_event(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _event_id: &str,
        _destination_calendar_id: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn rename_calendar(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _scope: crate::calendars::model::RenameScope,
        _name: &str,
    ) -> Result<(), ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        page: Option<&str>,
        free_busy: bool,
    ) -> Result<SyncPage, ProviderError>;
    fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError>;
    fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        _sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError>;
    fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError>;

    fn change_series(
        &self,
        _credential: &mut ProviderCredential,
        _operation: SeriesOperation<'_>,
        _save: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn find_occurrence(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _series_id: &str,
        _original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        Err(ProviderError::new(
            ProviderErrorKind::Unavailable,
            SyncReason::Unavailable,
        ))
    }
    fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Option<String>, ProviderError>;
    fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError>;
    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError>;
    fn invalidate_credentials(&self, identity: &ProviderAccountIdentity);
    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError>;
}

pub trait ProviderResolver: Send + Sync {
    fn resolve(
        &self,
        identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError>;
}

#[cfg(test)]
#[path = "domain_tests.rs"]
mod tests;
