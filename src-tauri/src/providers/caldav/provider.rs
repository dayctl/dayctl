mod connection;

mod account;
mod mutations;

use super::collection::Payload;
use crate::providers::{
    CalendarProvider, DecodedMutation, EventChange, ProviderAccountIdentity, ProviderAvailability,
    ProviderCalendar, ProviderCapabilities, ProviderCredential, ProviderError, ProviderEvent,
    ProviderId, SeriesOperation, StoredMutation, StoredMutationV1, SyncCursor, SyncPage,
    SyncReason,
};

#[derive(Default)]
pub struct CalDavProvider {
    #[cfg(test)]
    pub(crate) loopback: Option<super::CalDavTransport>,
    #[cfg(test)]
    pub(crate) rediscover: bool,
}

impl CalendarProvider for CalDavProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Caldav
    }

    fn availability(&self) -> ProviderAvailability {
        let available = cfg!(any(target_os = "macos", test));

        ProviderAvailability {
            available,
            reason: (!available).then_some("CalDAV is supported on macOS only."),
        }
    }

    fn capabilities(&self) -> ProviderCapabilities {
        ProviderCapabilities {
            calendar_discovery: true,
            incremental_sync: true,
            conditional_updates: true,
            conditional_deletes: true,
            idempotent_creation: true,
        }
    }

    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        self.open_account(account, supplied)
    }

    fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        self.calendars(credential)
    }

    fn rename_calendar(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        _scope: crate::calendars::model::RenameScope,
        name: &str,
    ) -> Result<(), ProviderError> {
        let collection = self.collection(credential, calendar_id)?;

        collection.login().set_displayname(&collection.url, name)
    }

    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        self.page(credential, calendar_id, cursor)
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
        sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        self.create(credential, calendar_id, change, sent, idempotency_key)
    }

    fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        self.update(credential, calendar_id, event_id, change, if_match)
    }

    fn change_series(
        &self,
        credential: &mut ProviderCredential,
        operation: SeriesOperation<'_>,
        _save: &mut dyn FnMut(&str) -> bool,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.change_recurring(credential, operation)
    }

    fn find_occurrence(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        series_id: &str,
        original: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        let day: String = original
            .chars()
            .filter(char::is_ascii_digit)
            .take(8)
            .collect();

        self.collection(credential, calendar_id)?
            .inspect(&format!("{series_id}#{day}"))
    }

    fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Option<String>, ProviderError> {
        self.remove(credential, calendar_id, event_id, if_match)
    }

    fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.collection(credential, calendar_id)?.inspect(event_id)
    }

    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        let payload: Payload = serde_json::from_str(raw)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;

        Ok(ProviderEvent {
            provider_event_id: "snapshot".to_owned(),
            etag: None,
            provider_payload: raw.to_owned(),
            event: Some(payload.event),
            deleted: false,
            recurrence: None,
            created_at: None,
            updated_at: None,
        })
    }

    fn invalidate_credentials(&self, _identity: &ProviderAccountIdentity) {}

    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        self.close_account(identity)
    }
}
