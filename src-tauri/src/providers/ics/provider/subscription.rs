use super::super::transport::{invalid_address, normalize, origin};
use crate::providers::ProviderError;
use crate::providers::icalendar::digest;
use oauth2::url::Url;
use serde::{Deserialize, Serialize};

#[derive(Clone, Deserialize, Serialize)]
pub struct Subscription {
    url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) approved: Option<String>,
}

impl Subscription {
    pub fn new(url: &str, allow_private: bool) -> Result<Self, ProviderError> {
        let url = normalize(url)?;
        Ok(Self {
            approved: allow_private.then(|| origin(&url)),
            url: url.into(),
        })
    }

    pub fn subject(&self) -> String {
        digest(self.url.as_bytes())
    }

    pub fn host(&self) -> String {
        self.url()
            .ok()
            .and_then(|url| url.host_str().map(str::to_owned))
            .unwrap_or_default()
    }

    pub fn secret(&self) -> Result<String, ProviderError> {
        serde_json::to_string(self).map_err(|_| invalid_address())
    }

    pub(super) fn url(&self) -> Result<Url, ProviderError> {
        Url::parse(&self.url).map_err(|_| invalid_address())
    }
}
