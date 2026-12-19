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
        if segments
            .last()
            .is_none_or(|id| id.is_empty() || id.len() > 1024)
        {
            return Err(GoogleApiError::invalid());
        }
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .pop_if_empty()
            .extend(segments);
        let response = self
            .client
            .patch(url)
            .bearer_auth(access_token)
            .json(&body)
            .send()
            .map_err(|_| GoogleApiError::transport())?;
        decode::<Value>(response).map(|_| ())
    }
}
