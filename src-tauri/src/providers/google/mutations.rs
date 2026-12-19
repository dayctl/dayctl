use crate::providers::{
    EventChange, ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent,
};

use super::GoogleProvider;
use super::api::GoogleApiError;
use super::encoding::{add_recurrence, encode_event, encode_new_event};
use super::mapping::map_google_event;
use super::ownership::{mark_owned, stable_event_id};
use super::reconciliation::reconcile;

impl GoogleProvider {
    pub(super) fn create_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        change: &EventChange,
        sent: Option<&EventChange>,
        idempotency_key: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let id = stable_event_id(idempotency_key)?;
        let mut body = encode_new_event(&change.event, change.recurrence.as_ref());
        mark_owned(&mut body, &id);
        let remote = self.request(credential, |token| {
            match self.api.get_event(token, calendar_id, &id) {
                Ok(existing) => match reconcile(&existing, &id, change, sent, true) {
                    Some(None) => Ok(existing),
                    Some(Some(rest)) => self.api.patch_event(
                        token,
                        calendar_id,
                        &id,
                        existing.etag.as_deref(),
                        &rest,
                    ),
                    None => Err(GoogleApiError::refused(409, "remoteChanged")),
                },
                Err(error) if error.status == Some(404) => {
                    self.api.insert_event(token, calendar_id, &id, &body)
                }
                Err(error) => Err(error),
            }
        })?;
        map_google_event(remote, false)
    }
    pub(super) fn update_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let mut body = encode_event(change);
        if let Some(recurrence) = &change.recurrence {
            add_recurrence(&mut body, &change.event, recurrence);
        }
        self.request(credential, |token| {
            match self
                .api
                .patch_event(token, calendar_id, event_id, Some(if_match), &body)
            {
                Ok(event) => Ok(event),
                Err(error) if error.status == Some(412) => {
                    let existing = self.api.get_event(token, calendar_id, event_id)?;
                    if reconcile(&existing, event_id, change, Some(change), false) == Some(None) {
                        Ok(existing)
                    } else {
                        Err(GoogleApiError::refused(409, "remoteChanged"))
                    }
                }
                Err(error) if error.status.is_none_or(|status| status >= 500) => {
                    let existing = self.api.get_event(token, calendar_id, event_id)?;
                    if existing.etag.as_deref() == Some(if_match) {
                        Err(error)
                    } else if reconcile(&existing, event_id, change, Some(change), false)
                        == Some(None)
                    {
                        Ok(existing)
                    } else {
                        Err(GoogleApiError::refused(409, "remoteChanged"))
                    }
                }
                Err(error) => Err(error),
            }
        })
        .and_then(|event| map_google_event(event, false))
    }
    pub(super) fn delete_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<(), ProviderError> {
        self.request(credential, |token| {
            self.api
                .delete_event(token, calendar_id, event_id, Some(if_match))
        })
    }
    pub(super) fn move_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        destination: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        match self.request(credential, |token| {
            self.api
                .move_event(token, calendar_id, event_id, destination)
        }) {
            Ok(event) => map_google_event(event, false),
            Err(error)
                if matches!(
                    error.kind,
                    ProviderErrorKind::Network
                        | ProviderErrorKind::RateLimited
                        | ProviderErrorKind::Authentication
                ) =>
            {
                Err(error)
            }
            Err(error) => self
                .inspect_event(credential, destination, event_id)?
                .filter(|event| !event.deleted)
                .ok_or(error),
        }
    }
    pub(super) fn inspect_event(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<Option<ProviderEvent>, ProviderError> {
        match self.request(credential, |token| {
            self.api.get_event(token, calendar_id, event_id)
        }) {
            Ok(event) => map_google_event(event, false).map(Some),
            Err(error) if error.kind == ProviderErrorKind::MissingResource => Ok(None),
            Err(error) => Err(error),
        }
    }
}
