use super::super::model::{CalendarListPage, EventPage};
use super::response::decode;
use super::{GoogleApi, GoogleApiError, PAGE_SIZES};
use oauth2::url::Url;

impl GoogleApi {
    pub(super) fn get_page(
        &self,
        access_token: &str,
        url: Url,
        query: &[(&str, &str)],
    ) -> Result<EventPage, GoogleApiError> {
        let mut result = Err(GoogleApiError::oversized());
        for size in PAGE_SIZES {
            let response = self
                .client
                .get(url.clone())
                .bearer_auth(access_token)
                .query(&[("maxResults", size)])
                .query(query)
                .send()
                .map_err(|_| GoogleApiError::transport())?;
            result = decode(response);
            if !matches!(&result, Err(error) if error.is_oversized()) {
                break;
            }
        }
        result
    }
    pub(in crate::providers::google) fn list_calendars_page(
        &self,
        access_token: &str,
        page_token: Option<&str>,
    ) -> Result<CalendarListPage, GoogleApiError> {
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .pop_if_empty()
            .push("users")
            .push("me")
            .push("calendarList");
        let mut request = self
            .client
            .get(url)
            .bearer_auth(access_token)
            .query(&[("maxResults", "250"), ("showHidden", "true")]);
        if let Some(token) = page_token {
            request = request.query(&[("pageToken", token)]);
        }
        decode(request.send().map_err(|_| GoogleApiError::transport())?)
    }
    pub fn list_instances(
        &self,
        access_token: &str,
        calendar_id: &str,
        event_id: &str,
        page_token: Option<&str>,
    ) -> Result<EventPage, GoogleApiError> {
        let mut url = self.event_url(calendar_id, Some(event_id))?;
        url.path_segments_mut()
            .map_err(|_| GoogleApiError::invalid())?
            .push("instances");
        let mut query = vec![("showDeleted", "true")];
        query.extend(page_token.map(|token| ("pageToken", token)));
        self.get_page(access_token, url, &query)
    }
}
