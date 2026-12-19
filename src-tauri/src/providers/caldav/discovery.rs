use reqwest::Url;

use super::xml::{APPLE, CALDAV, DAV, Entry, Login, entries, parse};
use super::{CalDavTransport, DavRequest, Depth};
use crate::calendars::model::{AccessLevel, RenameScope};
use crate::providers::{ProviderCalendar, ProviderError, ProviderErrorKind, SyncReason};

const PRINCIPAL: &str = "<d:current-user-principal/>";

#[derive(Debug)]
pub enum DiscoveryError {
    Provider(ProviderError),
    Untrusted(String),
}

impl DiscoveryError {
    pub fn into_provider(self) -> ProviderError {
        match self {
            Self::Provider(error) => error,
            Self::Untrusted(_) => {
                ProviderError::new(ProviderErrorKind::Rejected, SyncReason::AccountMismatch)
            }
        }
    }
}

impl From<ProviderError> for DiscoveryError {
    fn from(error: ProviderError) -> Self {
        Self::Provider(error)
    }
}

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
    let namespace = if name == "calendar-home-set" {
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

fn holds_events(entry: &Entry<'_, '_>) -> bool {
    let is_calendar = entry.prop(DAV, "resourcetype").is_some_and(|kind| {
        kind.children()
            .any(|node| node.has_tag_name((CALDAV, "calendar")))
    });
    let events = entry
        .prop(CALDAV, "supported-calendar-component-set")
        .is_none_or(|set| {
            set.children()
                .any(|node| node.attribute("name") == Some("VEVENT"))
        });

    is_calendar && events
}

fn calendar(entry: &Entry<'_, '_>, url: &Url) -> ProviderCalendar {
    let writable = entry
        .prop(DAV, "current-user-privilege-set")
        .is_some_and(|set| {
            set.descendants().any(|node| {
                node.has_tag_name((DAV, "write"))
                    || node.has_tag_name((DAV, "write-content"))
                    || node.has_tag_name((DAV, "all"))
            })
        });
    let name = entry
        .text(DAV, "displayname")
        .map(|name| name.trim().chars().take(200).collect())
        .unwrap_or_else(|| "Calendar".to_owned());

    ProviderCalendar {
        provider_calendar_id: url.to_string(),
        name,
        access_level: if writable {
            AccessLevel::Writer
        } else {
            AccessLevel::Reader
        },
        rename_scope: writable.then_some(RenameScope::Shared),
        color: entry
            .text(APPLE, "calendar-color")
            .and_then(|color| color.trim().get(..7).map(str::to_owned)),
    }
}
