use super::super::masters;
use super::super::repository::{self, EventChanges, SyncTarget};
use super::SyncEngine;
use super::{MAX_PAGES, provider_error, provider_event_to_remote, pull_failure};
use crate::database::Result;
use crate::providers::{
    CalendarProvider, ProviderCredential, ProviderError, ProviderErrorKind, SyncCursor, SyncReason,
    log_failure,
};
use crate::reminders::store as reminders;
use std::collections::HashSet;

impl SyncEngine {
    pub(super) fn sync_calendar(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        changes: &mut EventChanges,
    ) -> Result<()> {
        let mut full = target.sync_token.is_none();
        let mut generation = if full {
            self.database
                .with(|connection| repository::begin_full_sync(connection, target))?
        } else {
            target.generation
        };
        let mut cursor = target.sync_token.clone().map(SyncCursor);
        let mut changed_series = HashSet::new();
        for attempt in 0..=1 {
            let mut page_token: Option<String> = None;
            let mut seen = HashSet::new();
            let mut rejected = None;
            loop {
                if seen.len() >= MAX_PAGES {
                    return Err(pull_failure(SyncReason::PaginationLimit));
                }
                let page = match provider.synchronize_page(
                    credential,
                    &target.provider_calendar_id,
                    cursor.as_ref(),
                    page_token.as_deref(),
                    target.access_level == "freeBusyReader",
                ) {
                    Ok(page) => page,
                    Err(error)
                        if error.kind == ProviderErrorKind::CursorExpired
                            && !full
                            && attempt == 0 =>
                    {
                        full = true;
                        generation = self
                            .database
                            .with(|connection| repository::begin_full_sync(connection, target))?;
                        cursor = None;
                        break;
                    }
                    Err(error) => {
                        if let Some(delay) = error.retry_after {
                            self.database.with(|connection| {
                                repository::set_retry_after(connection, target, delay)
                            })?;
                        }
                        return Err(provider_error(error));
                    }
                };
                let next_page = page.next_page;
                let next_cursor = page.next_cursor;
                let mut mapped = page
                    .events
                    .iter()
                    .map(provider_event_to_remote)
                    .collect::<Vec<_>>();
                if !page.replaced_series.is_empty() {
                    let present: HashSet<_> = page
                        .events
                        .iter()
                        .map(|event| event.provider_event_id.as_str())
                        .collect();
                    let stored = self.database.with(|connection| {
                        repository::instances_of(connection, target, &page.replaced_series)
                    })?;
                    mapped.extend(
                        stored
                            .into_iter()
                            .filter(|id| !present.contains(id.as_str()))
                            .map(repository::RemoteEvent::removed),
                    );
                    changed_series.extend(page.replaced_series.iter().cloned());
                }
                for reason in &page.rejected {
                    log_failure(
                        target.provider.as_str(),
                        "pull_events",
                        "event",
                        &target.calendar_id,
                        1,
                        ProviderError::malformed(*reason),
                    );
                }
                rejected = rejected.or(page.rejected.first().copied());
                changed_series.extend(masters::series_of(&page.events));
                changes.add(self.database.with(|connection| {
                    repository::persist_page(connection, target, generation, mapped)
                })?);
                if let Some(defaults) = &page.default_reminders {
                    changes.updated += self.database.with(|connection| {
                        reminders::set_calendar_defaults(connection, &target.calendar_id, defaults)
                    })?;
                }
                if let Some(next) = next_page {
                    if !seen.insert(next.clone()) {
                        return Err(pull_failure(SyncReason::InvalidPageToken));
                    }
                    page_token = Some(next);
                    continue;
                }

                let unreadable = rejected.filter(|reason| {
                    target.provider.shares_resources()
                        && matches!(
                            reason,
                            SyncReason::UnsupportedResource | SyncReason::ResponseTooLarge
                        )
                });
                if let Some(reason) = rejected.filter(|_| unreadable.is_none()) {
                    return Err(pull_failure(reason));
                }
                let cursor =
                    next_cursor.ok_or_else(|| pull_failure(SyncReason::MissingSyncCursor))?;
                changes.add(self.database.with(|connection| {
                    repository::finish_sync(connection, target, generation, &cursor.0, full)
                })?);
                if target.access_level != "freeBusyReader" {
                    masters::refresh(
                        &self.database,
                        provider,
                        credential,
                        target,
                        &changed_series,
                    )?;
                }
                if let Some(reason) = unreadable {
                    return Err(pull_failure(reason));
                }
                return Ok(());
            }
        }
        Err(pull_failure(SyncReason::CursorExpired))
    }
}
