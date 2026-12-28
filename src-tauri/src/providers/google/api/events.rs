use oauth2::url::Url;
use reqwest::header::{CONTENT_LENGTH, IF_MATCH};
use serde_json::Value;

use super::super::model::{EventPage, GoogleEvent};
use super::error::decode_error;
use super::response::decode;
use super::{GoogleApi, GoogleApiError};

impl GoogleApi {
    pub fn list_events_page(
        &self,
        access_token: &str,
        calendar_id: &str,
        sync_token: Option<&str>,
        page_token: Option<&str>,
    ) -> Result<EventPage, GoogleApiError> {
        if calendar_id.is_empty() || calendar_id.len() > 1024 {
            return Err(GoogleApiError::invalid());
        }
        let url = self.event_url(calendar_id, None)?;
        let mut query = vec![("singleEvents", "true"), ("showDeleted", "true")];
        query.extend(sync_token.map(|token| ("syncToken", token)));
        query.extend(page_token.map(|token| ("pageToken", token)));
        self.get_page(access_token, url, &query)
    }
    pub fn get_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let response = self
            .client
            .get(self.event_url(calendar_id, Some(event_id))?)
            .bearer_auth(access_token)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }
    pub fn insert_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        event: &Value,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let mut payload = event.clone();
        let Some(object) = payload.as_object_mut() else {
            return Err(GoogleApiError::invalid());
        };
        object.insert("id".to_owned(), Value::String(event_id.to_owned()));
        let response = self
            .client
            .post(self.event_url(calendar_id, None)?)
            .query(&[("sendUpdates", "none"), ("conferenceDataVersion", "1")])
            .bearer_auth(access_token)
            .json(&payload)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }
    pub fn patch_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        etag: Option<&str>,
        mutation: &Value,
    ) -> Result<GoogleEvent, GoogleApiError> {
        let mut request = self
            .client
            .patch(self.event_url(calendar_id, Some(event_id))?)
            .query(&[("sendUpdates", "none")])
            .bearer_auth(access_token)
            .json(mutation);
        if let Some(etag) = etag {
            request = request.header(IF_MATCH, etag);
        }
        decode(request.send().map_err(|_| GoogleApiError::transport())?)
    }
    pub fn respond(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        etag: &str,
        attendee: &Value,
        notify: bool,
    ) -> Result<(), GoogleApiError> {
        let response = self
            .client
            .patch(self.event_url(calendar_id, Some(event_id))?)
            .query(&[("sendUpdates", if notify { "all" } else { "none" })])
            .bearer_auth(access_token)
            .header(IF_MATCH, etag)
            .json(&serde_json::json!({ "attendeesOmitted": true, "attendees": [attendee] }))
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode::<GoogleEvent>(response).map(|_| ())
    }
    pub fn move_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        destination: &str,
    ) -> Result<GoogleEvent, GoogleApiError> {
        if destination.is_empty() || destination.len() > 1024 {
            return Err(GoogleApiError::invalid());
        }
        let mut url = self.event_url(calendar_id, Some(event_id))?;
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .push("move");
        let response = self
            .client
            .post(url)
            .query(&[("destination", destination), ("sendUpdates", "none")])
            .header(CONTENT_LENGTH, 0)
            .bearer_auth(access_token)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode(response)
    }
    pub fn delete_event(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        etag: Option<&str>,
    ) -> Result<(), GoogleApiError> {
        let mut request = self
            .client
            .delete(self.event_url(calendar_id, Some(event_id))?)
            .query(&[("sendUpdates", "none")])
            .bearer_auth(access_token);
        if let Some(etag) = etag {
            request = request.header(IF_MATCH, etag);
        }
        let response = request.send().map_err(|_| GoogleApiError::transport())?;

        if response.status().is_success() || matches!(response.status().as_u16(), 404 | 410) {
            return Ok(());
        }
        Err(decode_error(response))
    }
    pub(super) fn event_url(
        &self,
        calendar_id: &str,
        event_id: Option<&str>,
    ) -> Result<Url, GoogleApiError> {
        let mut url = self.base_url.clone();
        let mut path = url
            .path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?;
        path.pop_if_empty()
            .push("calendars")
            .push(calendar_id)
            .push("events");
        if let Some(event_id) = event_id {
            path.push(event_id);
        }
        drop(path);
        Ok(url)
    }
}
