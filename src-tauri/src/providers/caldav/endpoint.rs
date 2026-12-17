use oauth2::url::Url;

use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

#[derive(Clone)]
pub struct CalDavEndpoint {
    base: Url,
    scheme: &'static str,
}

impl CalDavEndpoint {
    pub fn new(value: &str) -> Result<Self, ProviderError> {
        Self::parse(value, "https")
    }

    #[cfg(test)]
    pub(super) fn loopback(port: u16) -> Result<Self, ProviderError> {
        Self::parse(&format!("http://127.0.0.1:{port}/dav/"), "http")
    }

    fn parse(value: &str, scheme: &'static str) -> Result<Self, ProviderError> {
        validate_reference(value)?;

        let base = Url::parse(value).map_err(|_| invalid_endpoint())?;

        validate_url(&base, scheme)?;

        if base.query().is_some() {
            return Err(invalid_endpoint());
        }

        Ok(Self { base, scheme })
    }

    pub fn base(&self) -> &Url {
        &self.base
    }

    pub(super) fn requires_https(&self) -> bool {
        self.scheme == "https"
    }

    pub fn authority(&self) -> String {
        self.base.origin().ascii_serialization()
    }

    pub fn resolve(&self, href: &str) -> Result<Url, ProviderError> {
        self.resolve_from(&self.base, href)
    }

    pub fn resolve_from(&self, context: &Url, href: &str) -> Result<Url, ProviderError> {
        self.validate_target(context)?;
        validate_reference(href)?;

        let target = context.join(href).map_err(|_| invalid_endpoint())?;

        self.validate_target(&target)?;

        Ok(target)
    }

    pub fn validate_target(&self, target: &Url) -> Result<(), ProviderError> {
        validate_url(target, self.scheme)?;

        let apple = |url: &Url| url.host_str().is_some_and(apple_calendar_host);
        let trusted = target.origin() == self.base.origin()
            || (self.scheme == "https"
                && apple(&self.base)
                && apple(target)
                && target.port_or_known_default() == Some(443));

        if !trusted {
            return Err(ProviderError::new(
                ProviderErrorKind::Rejected,
                SyncReason::AccountMismatch,
            ));
        }

        Ok(())
    }
}

/// iCloud serves an account's calendars from numbered hosts beside its entry point.
fn apple_calendar_host(host: &str) -> bool {
    host == "caldav.icloud.com"
        || host
            .strip_suffix("-caldav.icloud.com")
            .and_then(|label| label.strip_prefix('p'))
            .is_some_and(|number| {
                !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit())
            })
}

fn validate_reference(value: &str) -> Result<(), ProviderError> {
    if value.is_empty()
        || value.trim() != value
        || value.contains('\\')
        || value.chars().any(char::is_control)
    {
        return Err(invalid_endpoint());
    }

    Ok(())
}

fn validate_url(url: &Url, scheme: &str) -> Result<(), ProviderError> {
    if url.scheme() != scheme
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid_endpoint());
    }

    Ok(())
}

fn invalid_endpoint() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::InvalidHttpRequest)
}

#[cfg(test)]
#[path = "endpoint_tests.rs"]
mod tests;
