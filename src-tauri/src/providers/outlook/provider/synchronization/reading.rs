use super::super::super::mapping;
use super::super::{OutlookProvider, unsupported};
use super::Snapshot;
use crate::providers::{
    ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, SyncReason,
};
use oauth2::url::Url;
use serde_json::Value;

impl OutlookProvider {
    pub(crate) fn event_url(
        &self,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Url, ProviderError> {
        self.api
            .url(&["me", "calendars", calendar_id, "events", event_id], &[])
    }

    pub(crate) fn read(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<Value>, ProviderError> {
        let url = self.event_url(calendar_id, event_id)?;
        match self.get(credential, url) {
            Ok(value) => Ok(Some(value)),
            Err(error) if error.kind == ProviderErrorKind::MissingResource => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub(crate) fn current(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Value, ProviderError> {
        let value = self
            .read(credential, calendar_id, event_id)?
            .ok_or(ProviderError::new(
                ProviderErrorKind::MissingResource,
                SyncReason::NotFound,
            ))?;
        if mapping::text(&value, "@odata.etag") != Some(if_match) {
            return Err(ProviderError::new(
                ProviderErrorKind::Conflict,
                SyncReason::Conflict,
            ));
        }
        if value["attendees"]
            .as_array()
            .is_some_and(|all| !all.is_empty())
            || value["type"] == "seriesMaster"
        {
            return Err(unsupported());
        }
        Ok(value)
    }

    pub(crate) fn inspect(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        let Some(value) = self.read(credential, calendar_id, event_id)? else {
            return Ok(None);
        };
        match value["type"].as_str() {
            Some("seriesMaster") => mapping::master(&value),
            _ => mapping::event(&value),
        }
        .map(Some)
    }

    pub(crate) fn snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        let snapshot: Snapshot = serde_json::from_str(raw)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;
        Ok(ProviderEvent {
            provider_event_id: "snapshot".to_owned(),
            etag: None,
            provider_payload: raw.to_owned(),
            event: Some(snapshot.event),
            deleted: false,
            recurrence: None,
            created_at: None,
            updated_at: None,
        })
    }
}
