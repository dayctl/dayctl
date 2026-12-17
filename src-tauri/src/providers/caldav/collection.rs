use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use percent_encoding::percent_decode_str;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::xml::{CALSERVER, DAV, Login, entries, malformed, parse};
use super::{CalDavTransport, DavRequest, Depth, PutCondition};
use crate::events::{model::EventInput, validation::validate_external_event};
use crate::providers::icalendar::{CalendarResource, CodecError};
use crate::providers::{ProviderError, ProviderErrorKind, ProviderEvent, SyncReason};

const MAX_ID_BYTES: usize = 900;
const WINDOW_DAYS: i64 = 366;
const CREATED_SUFFIX: &str = "_yellowey.ics";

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

fn window(now: DateTime<Utc>) -> (DateTime<Utc>, DateTime<Utc>) {
    let days = TimeDelta::days(WINDOW_DAYS);

    (now - days, now + days)
}

pub(super) fn split_id(id: &str) -> (&str, Option<&str>) {
    match id.split_once('#') {
        Some((name, day)) => (name, Some(day)),
        None => (id, None),
    }
}

fn event(id: String, etag: Option<String>, payload: String) -> ProviderEvent {
    ProviderEvent {
        provider_event_id: id,
        etag,
        provider_payload: payload,
        event: None,
        deleted: false,
        recurrence: None,
        created_at: None,
        updated_at: None,
    }
}

pub(super) fn retained(name: &str) -> ProviderEvent {
    event(name.to_owned(), None, String::new())
}

pub(super) fn tombstone(id: String) -> ProviderEvent {
    ProviderEvent {
        deleted: true,
        ..event(id, None, "{}".to_owned())
    }
}

pub(super) fn events(name: &str, etag: &str, ical: &str) -> Result<Vec<ProviderEvent>, CodecError> {
    if name.len() > MAX_ID_BYTES {
        return Err(CodecError::TooLarge);
    }

    let resource = CalendarResource::parse(ical)?;

    if !resource.has_event() {
        return Ok(Vec::new());
    }

    let locked = !resource.is_editable();

    resource
        .instances(viewer(), window(Utc::now()))?
        .into_iter()
        .enumerate()
        .map(|(index, instance)| {
            let original = instance.position.as_ref().map(|_| {
                let key = if instance.input.all_day {
                    "date"
                } else {
                    "dateTime"
                };
                json!({ key: instance.original })
            });
            let id = match &instance.position {
                Some(day) => format!("{name}#{day}"),
                None => name.to_owned(),
            };
            let payload = serde_json::to_string(&Payload {
                ical: (index == 0).then(|| ical.to_owned()),
                locked,
                event: instance.input.clone(),
                recurring_event_id: instance.position.map(|_| name.to_owned()),
                original_start_time: original,
            })
            .map_err(|_| CodecError::InvalidResource)?;
            let mut found = event(id, Some(etag.to_owned()), payload);
            found.event = Some(instance.input);
            Ok(found)
        })
        .collect()
}

fn inspected(
    name: &str,
    day: Option<&str>,
    etag: &str,
    ical: &str,
) -> Result<Option<ProviderEvent>, CodecError> {
    let resource = CalendarResource::parse(ical)?;
    let mut found = events(name, etag, ical)?.into_iter();

    if let Some(day) = day {
        let id = format!("{name}#{day}");
        return Ok(found.find(|event| event.provider_event_id == id));
    }

    if !resource.is_recurring() {
        return Ok(found.next());
    }

    let content = found
        .find_map(|event| event.event)
        .or_else(|| resource.single_event_input_in(viewer()).ok());
    let (Some(mut description), Some(input)) =
        (resource.series_description(viewer())?, content.clone())
    else {
        return Ok(None);
    };
    description["locked"] = json!(!resource.is_editable());
    description["event"] = json!(input);

    Ok(Some(ProviderEvent {
        recurrence: Some(description["recurrence"].to_string()),
        event: content,
        ..event(
            name.to_owned(),
            Some(etag.to_owned()),
            description.to_string(),
        )
    }))
}

pub(super) fn same_content(left: &EventInput, right: &EventInput) -> bool {
    let key = |input: &EventInput| {
        validate_external_event(input.clone()).ok().map(|input| {
            (
                input.title,
                input.all_day,
                input.starts_at,
                input.ends_at,
                input.location,
                input.description,
            )
        })
    };

    key(left) == key(right)
}
