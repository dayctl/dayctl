use std::time::Duration;

use oauth2::url::Url;
use reqwest::blocking::Client;

mod calendars;
mod error;
mod events;
mod pagination;
mod response;

pub use error::GoogleApiError;
pub(super) use error::provider_error;

const BASE_URL: &str = "https://www.googleapis.com/calendar/v3/";
pub(super) const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;
const PAGE_SIZES: [u32; 4] = [250, 50, 10, 1];

#[derive(Clone)]
pub struct GoogleApi {
    client: Client,
    base_url: Url,
}

impl GoogleApi {
    pub fn new() -> Result<Self, GoogleApiError> {
        Self::with_base_url(BASE_URL, true)
    }
    pub(crate) fn with_base_url(base_url: &str, https_only: bool) -> Result<Self, GoogleApiError> {
        let client = Client::builder()
            .https_only(https_only)
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| GoogleApiError::transport())?;
        let base_url = Url::parse(base_url).map_err(|_| GoogleApiError::transport())?;
        if https_only && base_url.scheme() != "https" {
            return Err(GoogleApiError::transport());
        }
        Ok(Self { client, base_url })
    }
}
