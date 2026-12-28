use reqwest::Method;
use serde_json::{Value, json};

use super::response::decode;
use super::{GoogleApi, GoogleApiError};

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
