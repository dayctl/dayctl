use super::super::error::invalid_request;
use crate::providers::ProviderError;
use reqwest::Method;

#[derive(Clone, Copy)]
pub enum Depth {
    Zero,
    One,
}

impl Depth {
    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::Zero => "0",
            Self::One => "1",
        }
    }
}

pub enum PutCondition<'a> {
    Create,
    Update(&'a str),
}

pub enum DavRequest<'a> {
    Options,
    Propfind {
        depth: Depth,
        xml: &'a str,
    },
    Report {
        depth: Depth,
        xml: &'a str,
    },
    Get,
    Proppatch {
        xml: &'a str,
    },
    Put {
        ical: &'a str,
        condition: PutCondition<'a>,
    },
    Delete {
        etag: &'a str,
    },
}

impl DavRequest<'_> {
    pub(super) fn method(&self) -> Method {
        match self {
            Self::Options => Method::OPTIONS,
            Self::Propfind { .. } => Method::from_bytes(b"PROPFIND").unwrap(),
            Self::Report { .. } => Method::from_bytes(b"REPORT").unwrap(),
            Self::Get => Method::GET,
            Self::Proppatch { .. } => Method::from_bytes(b"PROPPATCH").unwrap(),
            Self::Put { .. } => Method::PUT,
            Self::Delete { .. } => Method::DELETE,
        }
    }
}

pub(super) fn validate_credentials(username: &str, password: &str) -> Result<(), ProviderError> {
    if username.is_empty()
        || username.contains(':')
        || username.chars().any(char::is_control)
        || password.is_empty()
        || password.chars().any(char::is_control)
    {
        return Err(invalid_request());
    }

    Ok(())
}

pub(super) fn validate_body(body: &str) -> Result<(), ProviderError> {
    if body.is_empty() || body.len() > MAX_REQUEST_BYTES {
        return Err(invalid_request());
    }

    Ok(())
}

pub(super) const MAX_REQUEST_BYTES: usize = 4 * 1024 * 1024;
