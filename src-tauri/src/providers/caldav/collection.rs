mod description;
pub(in crate::providers) use description::describe_series;
use description::inspected;
pub(super) use description::{events, retained, same_content, tombstone};

use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use percent_encoding::percent_decode_str;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::xml::{CALSERVER, DAV, Login, entries, malformed, parse};
use super::{CalDavTransport, DavRequest, Depth, PutCondition};
use crate::events::model::EventInput;
use crate::providers::{ProviderError, ProviderErrorKind, ProviderEvent, SyncReason};

const MAX_ID_BYTES: usize = 900;
const WINDOW_DAYS: i64 = 366;
const CREATED_SUFFIX: &str = "_dayctl.ics";

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Payload {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ical: Option<String>,
    pub locked: bool,
    pub event: EventInput,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recurring_event_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub original_start_time: Option<Value>,
}

pub(super) struct Collection {
    pub transport: CalDavTransport,
    pub url: Url,
    pub username: String,
    pub password: String,
}

impl Collection {
    pub fn login(&self) -> Login<'_> {
        Login {
            transport: &self.transport,
            username: &self.username,
            password: &self.password,
        }
    }

    pub fn resource(&self, id: &str) -> Result<Url, ProviderError> {
        let name = if id.len() == 32 && id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            format!("./{id}{CREATED_SUFFIX}")
        } else {
            format!("./{id}")
        };

        self.transport.endpoint().resolve_from(&self.url, &name)
    }

    pub fn fetch(&self, id: &str) -> Result<Option<(String, String)>, ProviderError> {
        let response = self.login().send(&self.resource(id)?, DavRequest::Get)?;

        if matches!(response.status, 404 | 410) {
            return Ok(None);
        }

        let response = response.ensure_success()?;
        let etag = response.etag().ok_or_else(malformed)?.to_owned();
        let ical = String::from_utf8(response.body).map_err(|_| malformed())?;

        Ok(Some((ical, etag)))
    }

    pub fn put(
        &self,
        id: &str,
        ical: &[u8],
        condition: PutCondition<'_>,
    ) -> Result<(), ProviderError> {
        let ical = std::str::from_utf8(ical).map_err(|_| malformed())?;

        self.login()
            .send(&self.resource(id)?, DavRequest::Put { ical, condition })?
            .ensure_success()?;

        Ok(())
    }

    pub fn inspect(&self, id: &str) -> Result<Option<ProviderEvent>, ProviderError> {
        let (name, day) = split_id(id);
        let Some((ical, etag)) = self.fetch(name)? else {
            return Ok(None);
        };
        let resource = self.resource(name)?;
        let name = resource
            .path_segments()
            .and_then(|mut segments| segments.next_back())
            .ok_or_else(malformed)?;

        inspected(name, day, &etag, &ical).map_err(|_| unsupported())
    }

    pub fn saved(&self, id: &str) -> Result<ProviderEvent, ProviderError> {
        self.inspect(id)?.ok_or_else(|| {
            ProviderError::new(
                ProviderErrorKind::TemporarilyUnavailable,
                SyncReason::NotFound,
            )
        })
    }

    pub fn version(&self) -> Result<String, ProviderError> {
        let body = self
            .login()
            .propfind(&self.url, Depth::Zero, "<d:sync-token/><cs:getctag/>")?;
        let document = parse(&body)?;
        let entries = entries(&document)?;
        let entry = entries.first().ok_or_else(malformed)?;

        Ok(entry
            .text(DAV, "sync-token")
            .or_else(|| entry.text(CALSERVER, "getctag"))
            .unwrap_or_default())
    }
}

pub(super) fn same_path(left: &str, right: &str) -> bool {
    percent_decode_str(left).eq(percent_decode_str(right))
}

pub(super) fn unsupported() -> ProviderError {
    ProviderError::new(ProviderErrorKind::Rejected, SyncReason::UnsupportedResource)
}

pub(super) fn viewer() -> Tz {
    iana_time_zone::get_timezone()
        .ok()
        .and_then(|name| name.parse().ok())
        .unwrap_or(chrono_tz::UTC)
}

pub(super) fn now() -> DateTime<Utc> {
    let now = Utc::now();

    now - TimeDelta::nanoseconds(now.timestamp_subsec_nanos().into())
}

pub(super) fn split_id(id: &str) -> (&str, Option<&str>) {
    match id.split_once('#') {
        Some((name, day)) => (name, Some(day)),
        None => (id, None),
    }
}
