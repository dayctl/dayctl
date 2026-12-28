use super::super::super::api::Request;
use super::super::super::mapping;
use super::super::{CREATED_BY, OutlookProvider, unsupported};
use super::{same, write_body};
use crate::providers::{
    EventChange, ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, SyncReason,
};
use reqwest::Method;
use serde_json::{Value, json};

impl OutlookProvider {
    pub(crate) fn created(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        key: &str,
    ) -> Result<Option<Value>, ProviderError> {
        uuid::Uuid::parse_str(key).map_err(|_| unsupported())?;
        let filter = format!(
            "singleValueExtendedProperties/any(ep: ep/id eq '{CREATED_BY}' and ep/value eq '{key}')"
        );
        let url = self.api.url(
            &["me", "calendars", calendar_id, "events"],
            &[("$filter", &filter)],
        )?;
        let (mut found, _) = self.collect(credential, url)?;
        match found.len() {
            0 => Ok(None),
            1 => Ok(found.pop()),
            _ => Err(unsupported()),
        }
    }

    pub(crate) fn create(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        self.writable()?;
        if change.recurrence.is_some() {
            return Err(ProviderError::new(
                ProviderErrorKind::Rejected,
                SyncReason::UnsupportedRecurrence,
            ));
        }
        if self
            .created(credential, calendar_id, idempotency_key)?
            .is_none()
        {
            let mut body = write_body(change);
            body["transactionId"] = idempotency_key.into();
            body["singleValueExtendedProperties"] =
                json!([{ "id": CREATED_BY, "value": idempotency_key }]);
            let request = Request {
                method: Method::POST,
                url: self
                    .api
                    .url(&["me", "calendars", calendar_id, "events"], &[])?,
                etag: None,
                body: Some(body),
            };
            match self.send(credential, &request) {
                Ok(value) => return mapping::event(&value),
                Err(error) if error.kind == ProviderErrorKind::Conflict => (),
                Err(error) => return Err(error),
            }
        }
        let existing = self
            .created(credential, calendar_id, idempotency_key)?
            .ok_or(ProviderError::new(
                ProviderErrorKind::TemporarilyUnavailable,
                SyncReason::NotFound,
            ))?;
        let existing = mapping::event(&existing)?;
        let matches = |change: &EventChange| {
            existing
                .event
                .as_ref()
                .is_some_and(|event| same(event, &change.event))
        };
        if matches(change) {
            return Ok(existing);
        }
        match existing
            .etag
            .as_deref()
            .filter(|_| sent.is_some_and(matches))
        {
            Some(etag) => self.patch(
                credential,
                calendar_id,
                &existing.provider_event_id,
                change,
                etag,
            ),
            None => Err(ProviderError::new(
                ProviderErrorKind::Conflict,
                SyncReason::RemoteChanged,
            )),
        }
    }

    pub(crate) fn created_earlier(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        idempotency_key: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        self.created(credential, calendar_id, idempotency_key)?
            .as_ref()
            .map(mapping::event)
            .transpose()
    }
}
