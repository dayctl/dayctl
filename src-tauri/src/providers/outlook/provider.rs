mod requests;

mod account;
pub(crate) use account::identity;

mod discovery;
mod mutations;
mod synchronization;

use std::sync::Arc;

use oauth2::url::Url;
use serde_json::Value;

use super::api::{GraphApi, Request};
use crate::accounts::token::TokenManager;
use crate::providers::{
    AccessRule, CalendarProvider, EventChange, InvitationReply, ProviderAccountIdentity,
    ProviderAvailability, ProviderCalendar, ProviderCredential, ProviderError, ProviderErrorKind,
    ProviderEvent, ProviderId, SyncCursor, SyncPage, SyncReason,
};

const WINDOW_DAYS: i64 = 366;
const MAX_PAGES: usize = 1_000;
const MAX_EVENTS: usize = 50_000;
const CREATED_BY: &str = "String {5f6f2f0b-6f0c-4b52-9d1e-7a3c1b8e4d21} Name dayctl";

const WRITES_VERIFIED: bool = false;

pub struct OutlookProvider {
    api: GraphApi,
    tokens: Option<Arc<TokenManager>>,
    configured: bool,
    writes: bool,
}

fn unsupported() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::UnsupportedResource)
}

impl OutlookProvider {
    pub fn production() -> Result<Self, ProviderError> {
        let tokens = TokenManager::microsoft().ok().map(Arc::new);
        Ok(Self {
            api: GraphApi::new()?,
            configured: tokens.is_some(),
            tokens,
            writes: WRITES_VERIFIED,
        })
    }

    #[cfg(test)]
    pub(crate) fn with_api(api: GraphApi, tokens: Option<Arc<TokenManager>>, writes: bool) -> Self {
        Self {
            api,
            tokens,
            configured: true,
            writes,
        }
    }

    fn get(&self, credential: &mut ProviderCredential, url: Url) -> Result<Value, ProviderError> {
        self.send(credential, &Request::get(url))
    }
}

impl CalendarProvider for OutlookProvider {
    fn id(&self) -> ProviderId {
        ProviderId::Outlook
    }

    fn availability(&self) -> ProviderAvailability {
        ProviderAvailability {
            available: self.configured,
            reason: (!self.configured).then_some("Outlook is not configured in this build."),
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

    fn respond(
        &self,
        credential: &mut ProviderCredential,
        _calendar_id: &str,
        invitation: &ProviderEvent,
        reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        self.answer(credential, _calendar_id, invitation, reply)
    }

    fn list_access(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
    ) -> Result<Vec<AccessRule>, ProviderError> {
        self.access_rules(credential, calendar_id)
    }

    fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        self.synchronize(credential, calendar_id, cursor, _page, _free_busy)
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

    fn find_created(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        idempotency_key: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.created_earlier(credential, calendar_id, idempotency_key)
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
        self.inspect(credential, calendar_id, event_id)
    }

    fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        self.snapshot(raw)
    }

    fn invalidate_credentials(&self, account: &ProviderAccountIdentity) {
        if let Some(tokens) = &self.tokens {
            tokens.invalidate_for(&identity(&account.account_id, &account.subject));
        }
    }

    fn disconnect(&self, account: &ProviderAccountIdentity) -> Result<bool, ProviderError> {
        crate::accounts::microsoft::forget(&identity(&account.account_id, &account.subject))?;
        self.invalidate_credentials(account);
        Ok(false)
    }
}
