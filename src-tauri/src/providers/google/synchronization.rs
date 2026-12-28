use crate::providers::{ProviderCredential, ProviderError, SyncCursor, SyncPage, SyncReason};

use super::GoogleProvider;
use super::mapping::map_google_event;
use super::model::GoogleEvent;

impl GoogleProvider {
    pub(super) fn synchronize_page(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
        page: Option<&str>,
        free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        let page = self.request(credential, |token| {
            self.api
                .list_events_page(token, calendar_id, cursor.map(|c| c.0.as_str()), page)
        })?;
        let mut events = Vec::with_capacity(page.items.len());
        let mut rejected = Vec::new();
        for item in page.items {
            match serde_json::from_value::<GoogleEvent>(item)
                .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))
                .and_then(|event| map_google_event(event, free_busy))
            {
                Ok(event) => events.push(event),
                Err(error) => rejected.push(error.reason),
            }
        }
        Ok(SyncPage {
            replaced_series: Vec::new(),
            events,
            next_page: page.next_page_token,
            next_cursor: page.next_sync_token.map(SyncCursor),
            default_reminders: page.default_reminders.map(|value| value.to_string()),
            rejected,
        })
    }
}
