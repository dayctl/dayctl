use reqwest::Method;
use serde_json::{Value, json};

use super::response::decode;
use super::{GoogleApi, GoogleApiError};
use crate::providers::{AccessChange, GrantedRole};

impl GoogleApi {
    pub fn patch_calendar(
        &self,
        access_token: &str,
        calendar_id: &str,
        summary: &str,
    ) -> Result<(), GoogleApiError> {
        self.patch_metadata(
            access_token,
            &["calendars", calendar_id],
            json!({ "summary": summary }),
        )
    }

    pub fn patch_calendar_list_entry(
        &self,
        access_token: &str,
        calendar_id: &str,
        summary_override: &str,
    ) -> Result<(), GoogleApiError> {
        self.patch_metadata(
            access_token,
            &["users", "me", "calendarList", calendar_id],
            json!({ "summaryOverride": summary_override }),
        )
    }

    pub fn list_access(
        &self,
        access_token: &str,
        calendar_id: &str,
        page: Option<&str>,
    ) -> Result<Value, GoogleApiError> {
        let mut query = vec![("maxResults", "250")];
        query.extend(page.map(|page| ("pageToken", page)));
        self.metadata(
            access_token,
            Method::GET,
            &["calendars", calendar_id, "acl"],
            &query,
            None,
        )
    }

    pub fn change_access(
        &self,
        access_token: &str,
        calendar_id: &str,
        change: &AccessChange,
    ) -> Result<(), GoogleApiError> {
        let notify =
            |notify: &bool| [("sendNotifications", if *notify { "true" } else { "false" })];
        let role = |role: &GrantedRole| json!({ "role": role.as_str() });
        let base = ["calendars", calendar_id, "acl"];
        match change {
            AccessChange::Invite {
                address,
                role: granted,
                notify: send,
            } => {
                let mut body = role(granted);
                body["scope"] = json!({ "type": "user", "value": address });
                self.metadata(access_token, Method::POST, &base, &notify(send), Some(body))
            }
            AccessChange::Update {
                id,
                role: granted,
                notify: send,
            } => self.metadata(
                access_token,
                Method::PATCH,
                &["calendars", calendar_id, "acl", id],
                &notify(send),
                Some(role(granted)),
            ),
            AccessChange::Remove { id } => self.metadata(
                access_token,
                Method::DELETE,
                &["calendars", calendar_id, "acl", id],
                &[],
                None,
            ),
        }
        .map(|_| ())
    }

    fn patch_metadata(
        &self,
        access_token: &str,
        segments: &[&str],
        body: Value,
    ) -> Result<(), GoogleApiError> {
        self.metadata(access_token, Method::PATCH, segments, &[], Some(body))
            .map(|_| ())
    }

    fn metadata(
        &self,
        access_token: &str,
        method: Method,
        segments: &[&str],
        query: &[(&str, &str)],
        body: Option<Value>,
    ) -> Result<Value, GoogleApiError> {
        if segments
            .iter()
            .any(|segment| segment.is_empty() || segment.len() > 1024)
        {
            return Err(GoogleApiError::invalid());
        }
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .pop_if_empty()
            .extend(segments);
        let deletes = method == Method::DELETE;
        let mut request = self
            .client
            .request(method, url)
            .query(query)
            .bearer_auth(access_token);
        if let Some(body) = &body {
            request = request.json(body);
        }
        let response = request.send().map_err(|_| GoogleApiError::transport())?;
        if deletes && response.status().is_success() {
            return Ok(Value::Null);
        }
        decode(response)
    }
}
