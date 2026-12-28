use crate::accounts::token::TokenManager;
use crate::providers::{
    AccessChange, AccessRule, CalendarProvider, EventChange, InvitationReply,
    ProviderAccountIdentity, ProviderAvailability, ProviderCalendar, ProviderCredential,
    ProviderError, ProviderErrorKind, ProviderEvent, ProviderId, SeriesOperation, StoredMutationV1,
    SyncCursor, SyncPage, SyncReason,
};

use super::GoogleApi;

pub struct GoogleProvider {
    pub(in crate::providers) api: GoogleApi,
    pub(super) tokens: Option<std::sync::Arc<TokenManager>>,
    pub(super) configured: bool,
}

impl CalendarProvider for GoogleProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Google
    }
    fn availability(&self) -> ProviderAvailability {
        ProviderAvailability {
            available: self.configured,
            reason: (!self.configured).then_some("Google OAuth is not configured in this build."),
        }
    }
    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        GoogleProvider::authenticate_provider(self, account, supplied)
    }
    fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        GoogleProvider::discover_calendars(self, credential)
    }
    fn rename_calendar(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        scope: crate::calendars::model::RenameScope,
        name: &str,
    ) -> Result<(), ProviderError> {
        GoogleProvider::rename_calendar(self, credential, calendar_id, scope, name)
    }
    fn respond(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        invitation: &ProviderEvent,
        reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        self.respond_to_invitation(credential, calendar_id, invitation, reply)
    }
    fn list_access(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
    ) -> Result<Vec<AccessRule>, ProviderError> {
        self.access_rules(credential, calendar_id)
    }
    fn change_access(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &AccessChange,
    ) -> Result<(), ProviderError> {
        self.update_access(credential, calendar_id, change)
    }
    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        page: Option<&str>,
        free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        GoogleProvider::synchronize_page(self, credential, calendar_id, cursor, page, free_busy)
    }
    fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError> {
        GoogleProvider::decode_mutation(self, raw)
    }
    fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        GoogleProvider::create_event(self, credential, calendar_id, change, sent, idempotency_key)
    }
    fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        GoogleProvider::update_event(self, credential, calendar_id, event_id, change, if_match)
    }
    fn move_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        destination_calendar_id: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        GoogleProvider::move_event(
            self,
            credential,
            calendar_id,
            event_id,
            destination_calendar_id,
        )
    }
    fn find_occurrence(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        series_id: &str,
        original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        GoogleProvider::find_occurrence(self, credential, calendar_id, series_id, original)
    }
    fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Option<String>, ProviderError> {
        GoogleProvider::delete_event(self, credential, calendar_id, event_id, if_match)
            .map(|()| None)
    }
    fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        GoogleProvider::inspect_event(self, credential, calendar_id, event_id)
    }
    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        GoogleProvider::decode_event_snapshot(self, raw)
    }
    fn invalidate_credentials(&self, identity: &ProviderAccountIdentity) {
        GoogleProvider::invalidate_credentials(self, identity)
    }
    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        GoogleProvider::disconnect(self, identity)
    }
    fn change_series(
        &self,
        credential: &mut ProviderCredential,
        operation: SeriesOperation<'_>,
        save: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        if operation.series.scope == super::super::SeriesScope::Following {
            return Err(ProviderError::new(
                ProviderErrorKind::Rejected,
                SyncReason::UnsupportedRecurrence,
            ));
        }
        let new_id = super::stable_event_id(operation.idempotency_key)?;
        crate::providers::google_series::change(self, credential, &operation, &new_id, save)
    }
}
