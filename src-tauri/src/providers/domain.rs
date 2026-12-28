mod capabilities;
mod credential;
mod identity;
mod model;
mod sharing;
pub use capabilities::{ProviderAvailability, ProviderCapabilities, ProviderInfo};
pub use credential::ProviderCredential;
pub use identity::{
    CredentialPurpose, ProviderAccountIdentity, ProviderCredentialIdentity, ProviderId,
    UnknownProvider,
};
pub use model::{ProviderCalendar, ProviderEvent, SyncCursor, SyncPage};
pub use sharing::{AccessChange, AccessRule, GrantedRole, InvitationReply, InvitationResponse};

use super::diagnostics::{ProviderError, SyncReason};
use super::mutation::{
    DecodedMutation, EventChange, SeriesOperation, StoredMutation, StoredMutationV1,
};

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

fn unavailable<T>() -> Result<T, ProviderError> {
    Err(ProviderError::new(
        ProviderErrorKind::Unavailable,
        SyncReason::Unavailable,
    ))
}

pub trait CalendarProvider: Send + Sync {
    fn id(&self) -> ProviderId;
    fn availability(&self) -> ProviderAvailability;
    fn capabilities(&self) -> ProviderCapabilities {
        self.id().capabilities()
    }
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
        unavailable()
    }
    fn rename_calendar(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _scope: crate::calendars::model::RenameScope,
        _name: &str,
    ) -> Result<(), ProviderError> {
        unavailable()
    }
    fn scheduling_addresses(
        &self,
        _credential: &mut ProviderCredential,
    ) -> Result<Option<Vec<String>>, ProviderError> {
        Ok(None)
    }
    fn respond(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _invitation: &ProviderEvent,
        _reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        unavailable()
    }
    fn list_access(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
    ) -> Result<Vec<AccessRule>, ProviderError> {
        unavailable()
    }
    fn change_access(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _change: &AccessChange,
    ) -> Result<(), ProviderError> {
        unavailable()
    }
    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        page: Option<&str>,
        free_busy: bool,
    ) -> Result<SyncPage, ProviderError>;
    fn describe_series(&self, _series_id: &str, _payload: &str) -> Option<String> {
        None
    }
    fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError> {
        match StoredMutation::decode(raw) {
            Ok(DecodedMutation::Versioned(mutation)) => Ok(*mutation),
            _ => Err(ProviderError::malformed(SyncReason::InvalidJson)),
        }
    }
    fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        _sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError>;
    fn find_created(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        idempotency_key: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.inspect_event(credential, calendar_id, &idempotency_key.replace('-', ""))
    }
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
        unavailable()
    }
    fn find_occurrence(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _series_id: &str,
        _original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        unavailable()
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
