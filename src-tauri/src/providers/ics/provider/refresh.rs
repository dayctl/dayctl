use super::subscription::Subscription;
use super::{IcsProvider, unreadable};
use crate::providers::caldav::{Cursor, Delta};
use crate::providers::icalendar::{Feed, digest};
use crate::providers::{
    ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, SyncCursor, SyncPage,
    SyncReason,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct FeedCursor {
    inventory: Cursor,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    etag: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_modified: Option<String>,
    hash: String,
    refresh_seconds: i64,
    checked_at: i64,
    unreadable: bool,
}

pub(super) fn page(
    cursor: &FeedCursor,
    events: Vec<ProviderEvent>,
) -> Result<SyncPage, ProviderError> {
    Ok(SyncPage {
        replaced_series: Vec::new(),
        events,
        next_page: None,
        next_cursor: Some(SyncCursor(
            serde_json::to_string(cursor)
                .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?,
        )),
        default_reminders: None,
        rejected: cursor
            .unreadable
            .then_some(SyncReason::UnsupportedResource)
            .into_iter()
            .collect(),
    })
}

impl IcsProvider {
    pub(super) fn refresh(
        &self,
        credential: &mut ProviderCredential,
        _calendar_id: &str,
        cursor: Option<&SyncCursor>,
        _page: Option<&str>,
        _free_busy: bool,
    ) -> Result<SyncPage, ProviderError> {
        let now = Utc::now();
        let month = now.format("%Y-%m").to_string();
        let mut state = match cursor {
            Some(cursor) => serde_json::from_str::<FeedCursor>(&cursor.0)
                .ok()
                .filter(|state| state.inventory.month == month)
                .ok_or_else(|| {
                    ProviderError::new(ProviderErrorKind::CursorExpired, SyncReason::CursorExpired)
                })?,
            None => FeedCursor {
                inventory: Cursor::of_month(month),
                ..FeedCursor::default()
            },
        };
        let age = now.timestamp() - state.checked_at;
        if cursor.is_some()
            && !credential.refresh_requested()
            && (0..state.refresh_seconds).contains(&age)
        {
            return page(&state, Vec::new());
        }

        let subscription: Subscription = serde_json::from_str(credential.secret())
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;
        let download = self.transport.fetch(
            &subscription.url()?,
            subscription.approved.as_deref(),
            state.etag.as_deref(),
            state.last_modified.as_deref(),
        )?;
        state.checked_at = now.timestamp();
        let Some(download) = download else {
            return page(&state, Vec::new());
        };
        let hash = digest(&download.body);
        (state.etag, state.last_modified) = (download.etag, download.last_modified);
        if hash == state.hash {
            return page(&state, Vec::new());
        }

        let feed = Feed::parse(&download.body).map_err(unreadable)?;
        let resources = feed
            .resources
            .into_iter()
            .map(|resource| (digest(resource.uid.as_bytes()), resource.ical))
            .collect();
        let delta = Delta::snapshot(state.inventory, resources)?;
        state.inventory = delta.cursor;
        state.unreadable = !delta.rejected.is_empty();
        state.hash = hash;
        state.refresh_seconds = feed
            .refresh_seconds
            .unwrap_or(MIN_REFRESH_SECONDS)
            .clamp(MIN_REFRESH_SECONDS, MAX_REFRESH_SECONDS);
        page(&state, delta.events)
    }
}

pub(super) const MIN_REFRESH_SECONDS: i64 = 60 * 60;

pub(super) const MAX_REFRESH_SECONDS: i64 = 24 * 60 * 60;
