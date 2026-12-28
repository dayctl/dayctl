use std::io::Read;
use std::time::Duration;

use oauth2::url::Url;
use reqwest::Method;
use reqwest::blocking::{Client, Response};
use reqwest::header::IF_MATCH;
use serde_json::Value;

use crate::providers::caldav::{http_error, network_error, retry_delay};
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

const BASE: &str = "https://graph.microsoft.com/v1.0/";
const PAGE_SIZE: usize = 100;
const MAX_RESPONSE_BYTES: u64 = 16 * 1024 * 1024;

pub(crate) struct GraphApi {
    base: Url,
    client: Client,
}

pub(crate) struct Request<'a> {
    pub method: Method,
    pub url: Url,
    pub etag: Option<&'a str>,
    pub body: Option<Value>,
}

impl Request<'_> {
    pub fn get(url: Url) -> Self {
        Self {
            method: Method::GET,
            url,
            etag: None,
            body: None,
        }
    }
}

fn rejected() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::InvalidHttpRequest)
}

impl GraphApi {
    pub fn new() -> Result<Self, ProviderError> {
        Self::with_base(BASE)
    }

    pub(crate) fn with_base(base: &str) -> Result<Self, ProviderError> {
        let base = Url::parse(base).map_err(|_| rejected())?;
        let client = Client::builder()
            .https_only(base.scheme() == "https")
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|_| network_error())?;
        Ok(Self { base, client })
    }

    pub fn url(&self, segments: &[&str], query: &[(&str, &str)]) -> Result<Url, ProviderError> {
        if segments.iter().any(|segment| {
            segment.is_empty() || segment.len() > 1024 || matches!(*segment, "." | "..")
        }) {
            return Err(rejected());
        }
        let mut url = self.base.clone();
        url.path_segments_mut()
            .map_err(|()| rejected())?
            .pop_if_empty()
            .extend(segments);
        if !query.is_empty() {
            url.query_pairs_mut().extend_pairs(query);
        }
        Ok(url)
    }

    pub fn link(&self, value: &str) -> Result<Url, ProviderError> {
        let url = Url::parse(value)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidPageToken))?;
        if url.origin() != self.base.origin() || !url.path().starts_with(self.base.path()) {
            return Err(ProviderError::malformed(SyncReason::InvalidPageToken));
        }
        Ok(url)
    }

    pub fn send(&self, token: &str, request: &Request<'_>) -> Result<Value, ProviderError> {
        let mut builder = self
            .client
            .request(request.method.clone(), request.url.clone())
            .bearer_auth(token)
            .header("Prefer", "IdType=\"ImmutableId\"")
            .header("Prefer", "outlook.timezone=\"UTC\"")
            .header("Prefer", "outlook.body-content-type=\"text\"")
            .header("Prefer", format!("odata.maxpagesize={PAGE_SIZE}"));
        if let Some(etag) = request.etag {
            builder = builder.header(IF_MATCH, etag);
        }
        if let Some(body) = &request.body {
            builder = builder.json(body);
        }
        decode(builder.send().map_err(|_| network_error())?)
    }
}

fn decode(response: Response) -> Result<Value, ProviderError> {
    let status = response.status().as_u16();
    let retry_after = retry_delay(response.headers());
    let mut body = Vec::new();
    let read = response.take(MAX_RESPONSE_BYTES + 1).read_to_end(&mut body);
    if !(200..300).contains(&status) {
        let code = serde_json::from_slice::<Value>(&body)
            .ok()
            .and_then(|value| value["error"]["code"].as_str().map(str::to_ascii_lowercase))
            .unwrap_or_default();
        let expired = status == 410
            || ["syncstatenotfound", "syncstateinvalid", "resyncrequired"].contains(&code.as_str());
        let error = http_error(status, retry_after);
        return Err(if expired {
            ProviderError {
                kind: ProviderErrorKind::CursorExpired,
                reason: SyncReason::CursorExpired,
                ..error
            }
        } else if status == 503 && retry_after.is_some() {
            ProviderError {
                kind: ProviderErrorKind::RateLimited,
                reason: SyncReason::RateLimited,
                ..error
            }
        } else {
            error
        });
    }
    read.map_err(|_| network_error())?;
    if body.len() as u64 > MAX_RESPONSE_BYTES {
        return Err(ProviderError::malformed(SyncReason::ResponseTooLarge));
    }
    if body.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_slice(&body).map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))
}
