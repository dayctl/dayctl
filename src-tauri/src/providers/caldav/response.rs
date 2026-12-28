use std::io::Read;
use std::time::Duration;

use reqwest::blocking::Response;
use reqwest::header::{ETAG, HeaderMap, RETRY_AFTER};

use crate::providers::{ProviderError, SyncReason};

use super::error::{http_error, network_error};

pub(super) const MAX_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_ETAG_BYTES: usize = 1024;
const MAX_RETRY_AFTER: Duration = Duration::from_secs(24 * 60 * 60);

pub struct DavResponse {
    pub status: u16,
    pub headers: HeaderMap,
    pub retry_after: Option<Duration>,
    pub body: Vec<u8>,
}

impl DavResponse {
    pub fn is_success(&self) -> bool {
        (200..300).contains(&self.status)
    }

    pub fn etag(&self) -> Option<&str> {
        let mut values = self.headers.get_all(ETAG).iter();
        let value = values.next()?.to_str().ok()?;

        (values.next().is_none() && is_strong_etag(value)).then_some(value)
    }

    pub fn error(&self) -> Option<ProviderError> {
        (!self.is_success()).then(|| http_error(self.status, self.retry_after))
    }

    pub fn ensure_success(self) -> Result<Self, ProviderError> {
        match self.error() {
            Some(error) => Err(error),
            None => Ok(self),
        }
    }
}

pub(super) fn is_strong_etag(value: &str) -> bool {
    value.len() <= MAX_ETAG_BYTES
        && value
            .strip_prefix('"')
            .and_then(|rest| rest.strip_suffix('"'))
            .is_some_and(|tag| tag.bytes().all(|byte| matches!(byte, 0x21 | 0x23..=0x7e)))
}

pub(super) fn decode(response: Response) -> Result<DavResponse, ProviderError> {
    let status = response.status().as_u16();
    let headers = response.headers().clone();

    let retry_after = retry_delay(&headers);

    let mut body = Vec::new();

    let read = response.take(MAX_RESPONSE_BYTES + 1).read_to_end(&mut body);

    let failure = match read {
        Err(_) => Some(network_error()),
        Ok(_) if body.len() as u64 > MAX_RESPONSE_BYTES => {
            Some(ProviderError::malformed(SyncReason::ResponseTooLarge))
        }
        Ok(_) => None,
    };

    if let Some(failure) = failure {
        return Err(if (200..300).contains(&status) {
            ProviderError {
                status: Some(status),
                ..failure
            }
        } else {
            http_error(status, retry_after)
        });
    }

    Ok(DavResponse {
        status,
        headers,
        retry_after,
        body,
    })
}

pub(in crate::providers) fn retry_delay(headers: &HeaderMap) -> Option<Duration> {
    parse_retry_after(headers.get(RETRY_AFTER)?.to_str().ok()?)
}

fn parse_retry_after(value: &str) -> Option<Duration> {
    value
        .parse::<u64>()
        .ok()
        .map(Duration::from_secs)
        .or_else(|| {
            time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc2822)
                .ok()
                .map(|when| {
                    Duration::from_secs(
                        when.unix_timestamp()
                            .saturating_sub(time::OffsetDateTime::now_utc().unix_timestamp())
                            .max(0) as u64,
                    )
                })
        })
        .map(|delay| delay.min(MAX_RETRY_AFTER))
}
