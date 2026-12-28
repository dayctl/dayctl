use super::Download;
use crate::providers::caldav::{http_error, network_error, retry_delay};
use crate::providers::icalendar::MAX_FEED_BYTES;
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};
use oauth2::url::Url;
use reqwest::blocking::Response;
use reqwest::header::{ETAG, HeaderMap, HeaderName, LAST_MODIFIED};
use std::io::Read;

pub fn invalid_address() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::InvalidHttpRequest)
}

pub fn origin(url: &Url) -> String {
    format!(
        "{}:{}",
        url.host_str().unwrap_or_default(),
        url.port_or_known_default().unwrap_or(443)
    )
}

pub fn normalize(value: &str) -> Result<Url, ProviderError> {
    let value = value.trim();
    let secure = value
        .split_once("://")
        .filter(|(scheme, _)| {
            ["https", "webcal", "webcals"]
                .iter()
                .any(|known| scheme.eq_ignore_ascii_case(known))
        })
        .map(|(_, rest)| format!("https://{rest}"))
        .ok_or_else(invalid_address)?;
    if value.len() > 8192 || value.chars().any(|c| c.is_control() || c == '\\') {
        return Err(invalid_address());
    }
    let mut url = Url::parse(&secure).map_err(|_| invalid_address())?;
    url.set_fragment(None);
    if url.host().is_none() {
        return Err(invalid_address());
    }
    Ok(url)
}

pub(super) fn refused(status: u16, headers: &HeaderMap) -> ProviderError {
    let error = http_error(status, retry_delay(headers));
    if error.kind == ProviderErrorKind::Authentication {
        return ProviderError {
            kind: ProviderErrorKind::Permission,
            reason: SyncReason::PermissionDenied,
            ..error
        };
    }
    error
}

pub(super) fn validator(headers: &HeaderMap, name: HeaderName) -> Option<String> {
    let value = headers.get(name)?.to_str().ok()?;
    (!value.is_empty() && value.len() <= MAX_VALIDATOR_BYTES).then(|| value.to_owned())
}

pub(super) fn read(response: Response) -> Result<Download, ProviderError> {
    let (etag, last_modified) = (
        validator(response.headers(), ETAG),
        validator(response.headers(), LAST_MODIFIED),
    );
    let mut body = Vec::new();
    response
        .take(MAX_FEED_BYTES as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|_| network_error())?;
    if body.len() > MAX_FEED_BYTES {
        return Err(ProviderError::malformed(SyncReason::ResponseTooLarge));
    }
    Ok(Download {
        body,
        etag,
        last_modified,
    })
}

pub(super) const MAX_VALIDATOR_BYTES: usize = 1024;
