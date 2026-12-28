mod validation;
pub(super) use validation::{invalid_address, normalize, origin};
use validation::{read, refused};

use std::net::{IpAddr, SocketAddr, ToSocketAddrs};
use std::time::{Duration, Instant};

use oauth2::url::{Host, Url};
use reqwest::header::{ACCEPT, IF_MODIFIED_SINCE, IF_NONE_MATCH, LOCATION};

use super::address::{Reach, reach};
use crate::providers::caldav::{network_error, platform_trust};
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

const MAX_REDIRECTS: usize = 5;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone, Default)]
pub(super) struct Transport {
    #[cfg(test)]
    pub addresses: Option<fn(&str) -> Vec<IpAddr>>,
    #[cfg(test)]
    pub loopback: bool,
}

pub(super) struct Download {
    pub body: Vec<u8>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

impl Transport {
    fn secure(&self) -> bool {
        #[cfg(test)]
        if self.loopback {
            return false;
        }
        true
    }

    fn lookup(&self, url: &Url) -> Result<Vec<IpAddr>, ProviderError> {
        let port = url.port_or_known_default().unwrap_or(443);
        match url.host().ok_or_else(invalid_address)? {
            Host::Ipv4(address) => Ok(vec![address.into()]),
            Host::Ipv6(address) => Ok(vec![address.into()]),
            Host::Domain(host) => {
                #[cfg(test)]
                if let Some(addresses) = self.addresses {
                    return Ok(addresses(host));
                }
                Ok((host, port)
                    .to_socket_addrs()
                    .map_err(|_| network_error())?
                    .map(|address| address.ip())
                    .collect())
            }
        }
    }

    fn resolve(&self, url: &Url, approved: Option<&str>) -> Result<Vec<SocketAddr>, ProviderError> {
        if self.secure() && url.scheme() != "https" {
            return Err(invalid_address());
        }
        let addresses = self.lookup(url)?;
        if addresses.is_empty() {
            return Err(network_error());
        }
        for address in &addresses {
            let allowed = match reach(*address) {
                Reach::Public => true,
                Reach::Private => approved == Some(origin(url).as_str()),
                Reach::Forbidden => !self.secure() && address.is_loopback(),
            };
            if !allowed {
                return Err(ProviderError::new(
                    ProviderErrorKind::Rejected,
                    match reach(*address) {
                        Reach::Private => SyncReason::PrivateAddress,
                        _ => SyncReason::ForbiddenAddress,
                    },
                ));
            }
        }
        let port = url.port_or_known_default().unwrap_or(443);
        Ok(addresses
            .into_iter()
            .map(|address| SocketAddr::new(address, port))
            .collect())
    }

    pub fn fetch(
        &self,
        url: &Url,
        approved: Option<&str>,
        etag: Option<&str>,
        last_modified: Option<&str>,
    ) -> Result<Option<Download>, ProviderError> {
        let started = Instant::now();
        let mut url = url.clone();
        for _ in 0..=MAX_REDIRECTS {
            let remaining = TOTAL_TIMEOUT
                .checked_sub(started.elapsed())
                .ok_or_else(network_error)?;
            let addresses = self.resolve(&url, approved)?;
            let mut builder = platform_trust(Vec::new())?
                .no_proxy()
                .https_only(self.secure())
                .redirect(reqwest::redirect::Policy::none())
                .retry(reqwest::retry::never())
                .referer(false)
                .connect_timeout(CONNECT_TIMEOUT)
                .timeout(remaining);
            if let Some(Host::Domain(host)) = url.host() {
                builder = builder.resolve_to_addrs(host, &addresses);
            }
            let client = builder.build().map_err(|_| network_error())?;
            let mut request = client
                .get(url.clone())
                .header(ACCEPT, "text/calendar, */*;q=0.1");
            for (name, value) in [(IF_NONE_MATCH, etag), (IF_MODIFIED_SINCE, last_modified)] {
                if let Some(value) = value {
                    request = request.header(name, value);
                }
            }
            let response = request.send().map_err(|_| network_error())?;
            match response.status().as_u16() {
                200 => return read(response).map(Some),
                304 if etag.is_some() || last_modified.is_some() => return Ok(None),
                301 | 302 | 303 | 307 | 308 => {
                    let target = response
                        .headers()
                        .get(LOCATION)
                        .and_then(|value| value.to_str().ok())
                        .ok_or_else(network_error)?;
                    let mut next = url.join(target).map_err(|_| invalid_address())?;
                    next.set_fragment(None);
                    url = next;
                }
                status => return Err(refused(status, response.headers())),
            }
        }
        Err(invalid_address())
    }
}

#[cfg(test)]
#[path = "transport_tests.rs"]
mod tests;
