use std::sync::Arc;
use std::time::Duration;

use oauth2::url::Url;
use reqwest::Method;
use reqwest::blocking::{Client, ClientBuilder};
use reqwest::header::{CONTENT_TYPE, HeaderValue, IF_MATCH, IF_NONE_MATCH};
use rustls::pki_types::CertificateDer;
use rustls_platform_verifier::Verifier;

use crate::providers::ProviderError;

use super::endpoint::CalDavEndpoint;
use super::error::{invalid_request, network_error};
use super::response::{DavResponse, decode, is_strong_etag};

const MAX_REQUEST_BYTES: usize = 4 * 1024 * 1024;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Copy)]
pub enum Depth {
    Zero,
    One,
}

impl Depth {
    fn as_str(self) -> &'static str {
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
    fn method(&self) -> Method {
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

#[derive(Clone)]
pub struct CalDavTransport {
    endpoint: CalDavEndpoint,
    client: Client,
}

impl CalDavTransport {
    pub fn new(base_url: &str) -> Result<Self, ProviderError> {
        let endpoint = CalDavEndpoint::new(base_url)?;

        Self::with_client(endpoint, platform_trust(Vec::new())?, TOTAL_TIMEOUT)
    }

    #[cfg(test)]
    pub(crate) fn trusting(base_url: &str, root: Vec<u8>) -> Result<Self, ProviderError> {
        let endpoint = CalDavEndpoint::new(base_url)?;

        Self::with_client(
            endpoint,
            platform_trust(vec![root.into()])?.no_proxy(),
            TOTAL_TIMEOUT,
        )
    }

    fn with_client(
        endpoint: CalDavEndpoint,
        builder: ClientBuilder,
        timeout: Duration,
    ) -> Result<Self, ProviderError> {
        let client = builder
            .https_only(endpoint.requires_https())
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(timeout)
            .build()
            .map_err(|_| network_error())?;

        Ok(Self { endpoint, client })
    }

    #[cfg(test)]
    pub(crate) fn loopback(port: u16) -> Self {
        let endpoint = CalDavEndpoint::loopback(port).unwrap();

        Self::with_client(endpoint, Client::builder().no_proxy(), TOTAL_TIMEOUT).unwrap()
    }

    pub fn endpoint(&self) -> &CalDavEndpoint {
        &self.endpoint
    }

    pub fn execute(
        &self,
        target: &Url,
        username: &str,
        password: &str,
        request: DavRequest<'_>,
    ) -> Result<DavResponse, ProviderError> {
        self.endpoint.validate_target(target)?;

        validate_credentials(username, password)?;

        let mut builder = self
            .client
            .request(request.method(), target.clone())
            .basic_auth(username, Some(password));

        builder = match request {
            DavRequest::Options | DavRequest::Get => builder,

            DavRequest::Proppatch { xml } => {
                validate_body(xml)?;

                builder
                    .header(CONTENT_TYPE, "application/xml; charset=utf-8")
                    .body(xml.to_owned())
            }

            DavRequest::Propfind { depth, xml } | DavRequest::Report { depth, xml } => {
                validate_body(xml)?;

                builder
                    .header("Depth", depth.as_str())
                    .header(CONTENT_TYPE, "application/xml; charset=utf-8")
                    .body(xml.to_owned())
            }

            DavRequest::Put { ical, condition } => {
                validate_body(ical)?;

                let builder = builder
                    .header(CONTENT_TYPE, "text/calendar; charset=utf-8")
                    .body(ical.to_owned());

                match condition {
                    PutCondition::Create => builder.header(IF_NONE_MATCH, "*"),
                    PutCondition::Update(etag) => builder.header(IF_MATCH, strong_etag(etag)?),
                }
            }

            DavRequest::Delete { etag } => builder.header(IF_MATCH, strong_etag(etag)?),
        };

        let response = builder.send().map_err(|_| network_error())?;

        decode(response)
    }
}

/// Certificates are checked by the operating system, so a private authority the
/// user has trusted there works here and nothing else is relaxed.
fn platform_trust(roots: Vec<CertificateDer<'static>>) -> Result<ClientBuilder, ProviderError> {
    #[expect(deprecated)]
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let verifier = Verifier::new_with_extra_roots(roots, Arc::clone(&provider))
        .map_err(|_| network_error())?;
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|_| network_error())?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(verifier))
        .with_no_client_auth();

    Ok(Client::builder().use_preconfigured_tls(config))
}

fn validate_credentials(username: &str, password: &str) -> Result<(), ProviderError> {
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

fn validate_body(body: &str) -> Result<(), ProviderError> {
    if body.is_empty() || body.len() > MAX_REQUEST_BYTES {
        return Err(invalid_request());
    }

    Ok(())
}

fn strong_etag(value: &str) -> Result<HeaderValue, ProviderError> {
    if !is_strong_etag(value) {
        return Err(invalid_request());
    }

    HeaderValue::from_str(value).map_err(|_| invalid_request())
}

#[cfg(test)]
#[path = "transport_tests.rs"]
mod tests;
