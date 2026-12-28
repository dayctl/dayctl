mod calendars;
mod error;
use calendars::{calendar, holds_events};
pub use error::DiscoveryError;

use reqwest::Url;

use super::xml::{CALDAV, DAV, Login, entries, parse};
use super::{CalDavTransport, DavRequest, Depth};
use crate::providers::{ProviderCalendar, ProviderError, ProviderErrorKind, SyncReason};

const PRINCIPAL: &str = "<d:current-user-principal/>";

fn follow(transport: &CalDavTransport, context: &Url, href: &str) -> Result<Url, DiscoveryError> {
    transport
        .endpoint()
        .resolve_from(context, href)
        .map_err(|error| match context.join(href) {
            Ok(target) if error.reason == SyncReason::AccountMismatch => {
                DiscoveryError::Untrusted(target.origin().ascii_serialization())
            }
            _ => DiscoveryError::Provider(error),
        })
}

pub fn discover(
    transport: &CalDavTransport,
    username: &str,
    password: &str,
) -> Result<Vec<ProviderCalendar>, DiscoveryError> {
    let login = Login {
        transport,
        username,
        password,
    };
    let (context, principal) = principal(&login)?;
    let principal = follow(transport, &context, &principal)?;
    let homes = hrefs(
        &login,
        &principal,
        "<c:calendar-home-set/>",
        "calendar-home-set",
    )?;
    let mut calendars = Vec::new();

    for home in homes {
        let home = follow(transport, &principal, &home)?;
        let body = login.propfind(
            &home,
            Depth::One,
            "<d:resourcetype/><d:displayname/><a:calendar-color/>\
             <c:supported-calendar-component-set/><d:current-user-privilege-set/>",
        )?;
        let document = parse(&body)?;

        for entry in entries(&document)? {
            if !holds_events(&entry) {
                continue;
            }
            let mut url = follow(transport, &home, &entry.href)?;
            if !url.path().ends_with('/') {
                url.set_path(&format!("{}/", url.path()));
            }
            calendars.push(calendar(&entry, &url));
        }
    }

    if calendars.is_empty() {
        return Err(missing().into());
    }

    Ok(calendars)
}

pub(super) fn scheduling_addresses(login: &Login<'_>) -> Result<Vec<String>, ProviderError> {
    let (context, principal) = principal(login).map_err(DiscoveryError::into_provider)?;
    let principal =
        follow(login.transport, &context, &principal).map_err(DiscoveryError::into_provider)?;
    let home = match hrefs(
        login,
        &principal,
        "<c:calendar-home-set/>",
        "calendar-home-set",
    ) {
        Ok(homes) => {
            follow(login.transport, &principal, &homes[0]).map_err(DiscoveryError::into_provider)?
        }
        Err(error) if error.kind == ProviderErrorKind::MissingResource => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let options = login.send(&home, DavRequest::Options)?.ensure_success()?;
    let schedules = options.headers.get_all("dav").iter().any(|value| {
        value.to_str().is_ok_and(|value| {
            value
                .split(',')
                .any(|token| token.trim().eq_ignore_ascii_case("calendar-auto-schedule"))
        })
    });
    if !schedules {
        return Ok(Vec::new());
    }
    match hrefs(
        login,
        &principal,
        "<c:calendar-user-address-set/>",
        "calendar-user-address-set",
    ) {
        Err(error) if error.kind == ProviderErrorKind::MissingResource => Ok(Vec::new()),
        result => result,
    }
}

fn missing() -> ProviderError {
    ProviderError::new(ProviderErrorKind::MissingResource, SyncReason::NotFound)
}

fn principal(login: &Login<'_>) -> Result<(Url, String), DiscoveryError> {
    let base = login.transport.endpoint().base().clone();
    let first = hrefs(login, &base, PRINCIPAL, "current-user-principal");

    let failure = match first {
        Ok(mut found) => return Ok((base, found.swap_remove(0))),
        Err(error) if error.kind == ProviderErrorKind::Authentication => return Err(error.into()),
        Err(error) => error,
    };

    let mut url = login.transport.endpoint().resolve("/.well-known/caldav")?;
    let response = login.send(&url, DavRequest::Get)?;

    if (300..400).contains(&response.status) {
        let location = response
            .headers
            .get("location")
            .and_then(|value| value.to_str().ok())
            .ok_or(failure)?;
        url = follow(login.transport, &url, location)?;
    }

    let mut found = hrefs(login, &url, PRINCIPAL, "current-user-principal")?;

    Ok((url, found.swap_remove(0)))
}

fn hrefs(
    login: &Login<'_>,
    url: &Url,
    prop: &str,
    name: &str,
) -> Result<Vec<String>, ProviderError> {
    let body = login.propfind(url, Depth::Zero, prop)?;
    let document = parse(&body)?;
    let namespace = if name.starts_with("calendar-") {
        CALDAV
    } else {
        DAV
    };
    let found: Vec<String> = entries(&document)?
        .iter()
        .flat_map(|entry| entry.hrefs(namespace, name))
        .collect();

    if found.is_empty() {
        return Err(missing());
    }

    Ok(found)
}
