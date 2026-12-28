use super::super::CalDavTransport;
use super::super::collection::{Collection, split_id, unsupported};
use super::super::inventory::Cursor;
use super::CalDavProvider;
use crate::providers::{
    ProviderCredential, ProviderError, ProviderErrorKind, SyncCursor, SyncPage, SyncReason,
};
use chrono::Utc;
use reqwest::Url;

impl CalDavProvider {
    pub(super) fn transport(
        &self,
        credential: &ProviderCredential,
    ) -> Result<CalDavTransport, ProviderError> {
        #[cfg(test)]
        if let Some(transport) = &self.loopback {
            return Ok(transport.clone());
        }

        CalDavTransport::new(credential.server())
    }

    pub(super) fn collection(
        &self,
        credential: &ProviderCredential,
        calendar_id: &str,
    ) -> Result<Collection, ProviderError> {
        let transport = self.transport(credential)?;
        let url = Url::parse(calendar_id).map_err(|_| unsupported())?;

        transport.endpoint().validate_target(&url)?;

        Ok(Collection {
            transport,
            url,
            username: credential.subject().to_owned(),
            password: credential.secret().to_owned(),
        })
    }

    pub(super) fn current(
        &self,
        collection: &Collection,
        id: &str,
    ) -> Result<(String, String), ProviderError> {
        collection.fetch(split_id(id).0)?.ok_or_else(|| {
            ProviderError::new(ProviderErrorKind::MissingResource, SyncReason::NotFound)
        })
    }

    pub fn page(
        &self,
        credential: &ProviderCredential,
        calendar_id: &str,
        cursor: Option<&SyncCursor>,
    ) -> Result<SyncPage, ProviderError> {
        let month = Utc::now().format("%Y-%m").to_string();
        let previous = match cursor {
            Some(cursor) => serde_json::from_str::<Cursor>(&cursor.0)
                .ok()
                .filter(|cursor| cursor.month == month)
                .ok_or_else(|| {
                    ProviderError::new(ProviderErrorKind::CursorExpired, SyncReason::CursorExpired)
                })?,
            None => Cursor::of_month(month),
        };
        let delta = self.collection(credential, calendar_id)?.delta(previous)?;
        let next = serde_json::to_string(&delta.cursor)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;

        Ok(SyncPage {
            replaced_series: Vec::new(),
            events: delta.events,
            next_page: None,
            next_cursor: Some(SyncCursor(next)),
            default_reminders: None,
            rejected: delta.rejected,
        })
    }
}
