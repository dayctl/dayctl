mod refresh;
mod subscription;
pub use subscription::Subscription;

use super::transport::{Transport, invalid_address};
use crate::providers::caldav::describe_series;
use crate::providers::icalendar::{CodecError, Feed};
use crate::providers::{
    CalendarProvider, EventChange, ProviderAccountIdentity, ProviderAvailability, ProviderCalendar,
    ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, ProviderId,
    StoredMutationV1, SyncCursor, SyncPage, SyncReason,
};

#[derive(Default)]
pub struct IcsProvider {
    pub(super) transport: Transport,
}

fn unreadable(error: CodecError) -> ProviderError {
    ProviderError::malformed(match error {
        CodecError::TooLarge => SyncReason::ResponseTooLarge,
        _ => SyncReason::InvalidFeed,
    })
}

fn read_only<T>() -> Result<T, ProviderError> {
    Err(ProviderError::new(
        ProviderErrorKind::Permission,
        SyncReason::PermissionDenied,
    ))
}

impl IcsProvider {
    #[cfg(test)]
    pub(crate) fn loopback() -> Self {
        Self {
            transport: Transport {
                addresses: None,
                loopback: true,
            },
        }
    }

    pub fn preview(&self, subscription: &Subscription) -> Result<Option<String>, ProviderError> {
        let download = self
            .transport
            .fetch(
                &subscription.url()?,
                subscription.approved.as_deref(),
                None,
                None,
            )?
            .ok_or_else(invalid_address)?;
        Feed::parse(&download.body)
            .map(|feed| feed.name)
            .map_err(unreadable)
    }
}

impl CalendarProvider for IcsProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Ics
    }

    fn availability(&self) -> ProviderAvailability {
        let available = cfg!(any(target_os = "macos", test));
        ProviderAvailability {
            available,
            reason: (!available).then_some("Calendar subscriptions are supported on macOS only."),
        }
    }

    fn authenticate(
        &self,
        account: &ProviderAccountIdentity,
        supplied: Option<&str>,
    ) -> Result<ProviderCredential, ProviderError> {
        let secret = match supplied {
            Some(secret) => secret.to_owned(),
            #[cfg(target_os = "macos")]
            None => crate::accounts::subscription::secret(account)?,
            #[cfg(not(target_os = "macos"))]
            None => return read_only(),
        };
        Ok(ProviderCredential::new(
            &account.account_id,
            &account.subject,
            secret,
        ))
    }

    fn discover_calendars(
        &self,
        _credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        Ok(Vec::new())
    }

    fn rename_calendar(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _scope: crate::calendars::model::RenameScope,
        _name: &str,
    ) -> Result<(), ProviderError> {
        Ok(())
    }

    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        _calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        self.refresh(credential, _calendar_id, cursor, _page, _free_busy)
    }

    fn describe_series(&self, id: &str, payload: &str) -> Option<String> {
        describe_series(id, payload)
    }

    fn decode_mutation(&self, _raw: &str) -> Result<StoredMutationV1, ProviderError> {
        read_only()
    }

    fn create_event(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _change: &EventChange,
        _sent: Option<&EventChange>,
        _idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        read_only()
    }

    fn update_event(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _event_id: &str,
        _change: &EventChange,
        _if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        read_only()
    }

    fn delete_event(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _event_id: &str,
        _if_match: &str,
    ) -> Result<Option<String>, ProviderError> {
        read_only()
    }

    fn inspect_event(
        &self,
        _credential: &mut ProviderCredential,
        _calendar_id: &str,
        _event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        Ok(None)
    }

    fn decode_event_snapshot(&self, _raw: &str) -> Result<ProviderEvent, ProviderError> {
        read_only()
    }

    fn invalidate_credentials(&self, _identity: &ProviderAccountIdentity) {}

    fn disconnect(&self, identity: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        #[cfg(target_os = "macos")]
        crate::accounts::subscription::forget(identity)?;
        #[cfg(not(target_os = "macos"))]
        let _ = identity;
        Ok(true)
    }
}
