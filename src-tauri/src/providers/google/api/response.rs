use std::io::Read;

use reqwest::blocking::Response;
use serde::Deserialize;

use super::error::decode_error;
use super::{GoogleApiError, MAX_RESPONSE_BYTES};

pub(super) fn decode<T: for<'de> Deserialize<'de>>(
    response: Response,
) -> Result<T, GoogleApiError> {
    if !response.status().is_success() {
        return Err(decode_error(response));
    }
    let mut body = Vec::new();
    response
        .take(MAX_RESPONSE_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(|_| GoogleApiError::transport())?;
    if body.len() as u64 > MAX_RESPONSE_BYTES {
        return Err(GoogleApiError::oversized());
    }
    serde_json::from_slice(&body).map_err(|_| GoogleApiError::malformed())
}
