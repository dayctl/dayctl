use crate::providers::{ProviderCalendar, ProviderCredential, ProviderError, SyncReason};

use super::GoogleProvider;

impl GoogleProvider {
    pub(super) fn discover_calendars(
        &self,
        credential: &mut ProviderCredential,
    ) -> Result<Vec<ProviderCalendar>, ProviderError> {
        let mut calendars = Vec::new();
        let mut page_token = None;
        for _ in 0..100 {
            let page = self.request(credential, |token| {
                self.api.list_calendars_page(token, page_token.as_deref())
            })?;
            if calendars.len() + page.items.len() > 5_000 {
                return Err(ProviderError::malformed(SyncReason::PaginationLimit));
            }
            calendars.extend(page.items.into_iter().filter_map(|calendar| {
                Some(ProviderCalendar {
                    provider_calendar_id: calendar.id,
                    name: calendar.summary,
                    access_level: crate::calendars::model::AccessLevel::from_provider(
                        &calendar.access_role,
                    )?,
                    color: calendar.background_color,
                })
            }));
            let Some(next) = page.next_page_token else {
                return Ok(calendars);
            };
            page_token = Some(next);
        }
        Err(ProviderError::malformed(SyncReason::PaginationLimit))
    }
}
