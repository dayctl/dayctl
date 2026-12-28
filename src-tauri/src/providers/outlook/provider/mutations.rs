mod creation;

use super::super::api::Request;
use super::super::mapping;
use super::{OutlookProvider, unsupported};
use crate::events::model::EventInput;
use crate::events::validation::validate_external_event;
use crate::providers::{
    EventChange, EventField, InvitationReply, InvitationResponse, ProviderCredential,
    ProviderError, ProviderErrorKind, ProviderEvent, SyncReason,
};
use reqwest::Method;
use serde_json::{Value, json};

pub(super) fn same(left: &EventInput, right: &EventInput) -> bool {
    let key = |input: &EventInput| {
        validate_external_event(EventInput {
            calendar_id: None,
            ..input.clone()
        })
        .ok()
    };
    key(left) == key(right)
}

pub(super) fn write_body(change: &EventChange) -> Value {
    let event = &change.event;
    let mut body = json!({});
    if change.includes(EventField::Title) {
        body["subject"] = event.title.clone().into();
    }
    if change.includes(EventField::Description) {
        body["body"] = json!({
            "contentType": "text",
            "content": event.description.clone().unwrap_or_default(),
        });
    }
    if change.includes(EventField::Location) {
        body["location"] = json!({ "displayName": event.location.clone().unwrap_or_default() });
    }
    if change.includes(EventField::Time) {
        let moment = |value: &str| {
            let local = if event.all_day {
                format!("{value}T00:00:00")
            } else {
                value.trim_end_matches('Z').to_owned()
            };
            json!({ "dateTime": local, "timeZone": "UTC" })
        };
        body["isAllDay"] = event.all_day.into();
        body["start"] = moment(&event.starts_at);
        body["end"] = moment(&event.ends_at);
    }
    body
}

impl OutlookProvider {
    pub(super) fn writable(&self) -> Result<(), ProviderError> {
        self.writes.then_some(()).ok_or(ProviderError::new(
            ProviderErrorKind::Permission,
            SyncReason::PermissionDenied,
        ))
    }

    pub(super) fn patch(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        let current = self.current(credential, calendar_id, event_id, if_match)?;
        if change.recurrence.is_some()
            || (change.includes(EventField::Description) && !current["onlineMeeting"].is_null())
        {
            return Err(unsupported());
        }
        let request = Request {
            method: Method::PATCH,
            url: self.event_url(calendar_id, event_id)?,
            etag: Some(if_match),
            body: Some(write_body(change)),
        };
        mapping::event(&self.send(credential, &request)?)
    }

    pub(super) fn answer(
        &self,
        credential: &mut ProviderCredential,
        _calendar_id: &str,
        invitation: &ProviderEvent,
        reply: &InvitationReply,
    ) -> Result<(), ProviderError> {
        self.writable()?;
        let action = match reply.response {
            InvitationResponse::Accepted => "accept",
            InvitationResponse::Tentative => "tentativelyAccept",
            InvitationResponse::Declined => "decline",
        };
        let request = Request {
            method: Method::POST,
            url: self.api.url(
                &["me", "events", &invitation.provider_event_id, action],
                &[],
            )?,
            etag: None,
            body: Some(json!({ "sendResponse": reply.notify })),
        };
        self.send(credential, &request).map(|_| ())
    }

    pub(super) fn update(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        change: &EventChange,
        if_match: &str,
    ) -> Result<ProviderEvent, ProviderError> {
        self.writable()?;
        self.patch(credential, calendar_id, event_id, change, if_match)
    }

    pub(super) fn remove(
        &self,
        credential: &mut ProviderCredential,
        calendar_id: &str,
        event_id: &str,
        if_match: &str,
    ) -> Result<Option<String>, ProviderError> {
        self.writable()?;
        match self.current(credential, calendar_id, event_id, if_match) {
            Err(error) if error.kind == ProviderErrorKind::MissingResource => return Ok(None),
            result => result?,
        };
        let request = Request {
            method: Method::DELETE,
            url: self.event_url(calendar_id, event_id)?,
            etag: Some(if_match),
            body: None,
        };
        match self.send(credential, &request) {
            Ok(_) => Ok(None),
            Err(error) if error.kind == ProviderErrorKind::MissingResource => Ok(None),
            Err(error) => Err(error),
        }
    }
}
