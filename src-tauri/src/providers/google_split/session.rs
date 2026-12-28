use super::super::google::{GoogleApi, GoogleApiError, GoogleEvent};
use super::{MAX_INSTANCE_PAGES, changed_elsewhere, unsupported};
use serde_json::Value;

pub struct Session<'a> {
    pub api: &'a GoogleApi,
    pub token: &'a str,
    pub calendar_id: &'a str,
}

impl Session<'_> {
    pub fn find(&self, id: &str) -> Result<Option<GoogleEvent>, GoogleApiError> {
        match self.api.get_event(self.token, self.calendar_id, id) {
            Ok(event) if event.status.as_deref() != Some("cancelled") => Ok(Some(event)),
            Ok(_) => Ok(None),
            Err(error) if matches!(error.status, Some(404 | 410)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub fn raw(&self, id: &str) -> Result<Option<GoogleEvent>, GoogleApiError> {
        match self.api.get_event(self.token, self.calendar_id, id) {
            Ok(event) => Ok(Some(event)),
            Err(error) if matches!(error.status, Some(404 | 410)) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub fn patch(&self, id: &str, etag: Option<&str>, body: &Value) -> Result<(), GoogleApiError> {
        let etag = etag
            .filter(|etag| !etag.trim().is_empty())
            .ok_or_else(changed_elsewhere)?;
        self.api
            .patch_event(self.token, self.calendar_id, id, Some(etag), body)
            .map(drop)
    }

    pub fn delete(&self, id: &str, etag: Option<&str>) -> Result<(), GoogleApiError> {
        let etag = etag
            .filter(|etag| !etag.trim().is_empty())
            .ok_or_else(changed_elsewhere)?;
        self.api
            .delete_event(self.token, self.calendar_id, id, Some(etag))
    }

    pub fn instances(&self, id: &str) -> Result<Vec<GoogleEvent>, GoogleApiError> {
        let mut found = Vec::new();
        let mut page: Option<String> = None;
        for _ in 0..MAX_INSTANCE_PAGES {
            let next =
                self.api
                    .list_instances(self.token, self.calendar_id, id, page.as_deref())?;
            for item in next.items {
                found.push(serde_json::from_value(item).map_err(|_| unsupported())?);
            }
            page = next.next_page_token;
            if page.is_none() {
                return Ok(found);
            }
        }
        Err(unsupported())
    }
}
