use crate::calendars::model::{AccessLevel, RenameScope};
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
                let access_level = match calendar.access_role.as_str() {
                    "writerWithoutPrivateAccess" => AccessLevel::Writer,
                    role => AccessLevel::from_provider(role)?,
                };
                let personal_name = calendar
                    .summary_override
                    .as_deref()
                    .map(str::trim)
                    .filter(|name| !name.is_empty());
                let shared = access_level == AccessLevel::Owner
                    && !calendar.primary
                    && personal_name.is_none();
                Some(ProviderCalendar {
                    provider_calendar_id: calendar.id,
                    name: personal_name.map_or(calendar.summary.clone(), str::to_owned),
                    access_level,
                    color: calendar.background_color,
                    rename_scope: Some(if shared {
                        RenameScope::Shared
                    } else {
                        RenameScope::Personal
                    }),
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

impl GoogleProvider {
    pub(super) fn rename_calendar(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        scope: RenameScope,
        name: &str,
    ) -> Result<(), ProviderError> {
        self.request(credential, |token| match scope {
            RenameScope::Shared => self.api.patch_calendar(token, calendar_id, name),
            RenameScope::Personal => self.api.patch_calendar_list_entry(token, calendar_id, name),
        })
    }
}
