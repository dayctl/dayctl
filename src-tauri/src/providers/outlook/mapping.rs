mod payload;
use payload::payload;

use chrono::{DateTime, NaiveDateTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde_json::{Value, json};

use super::recurrence;
use crate::events::model::EventInput;
use crate::events::validation::{ExternalEventError, validate_external_event};
use crate::providers::{ProviderError, ProviderEvent, SyncReason, windows_zones};

const INSTANT: &str = "%Y-%m-%dT%H:%M:%S.000Z";

pub(super) fn text<'a>(value: &'a Value, name: &str) -> Option<&'a str> {
    value[name].as_str().filter(|text| !text.is_empty())
}

pub(super) fn id(value: &Value) -> Result<&str, ProviderError> {
    text(value, "id")
        .filter(|id| id.len() <= 1024)
        .ok_or(ProviderError::malformed(SyncReason::MissingEventId))
}

fn zone(name: Option<&str>) -> Option<Tz> {
    windows_zones::zone(name?)
}

fn instant(value: &Value, missing: SyncReason) -> Result<DateTime<Utc>, ProviderError> {
    let local = text(value, "dateTime").ok_or(ProviderError::malformed(missing))?;
    let invalid = ProviderError::malformed(SyncReason::InvalidTimestamp);
    let local = NaiveDateTime::parse_from_str(local.trim_end_matches('Z'), "%Y-%m-%dT%H:%M:%S%.f")
        .map_err(|_| invalid)?;
    zone(text(value, "timeZone").or(Some("UTC")))
        .ok_or(invalid)?
        .from_local_datetime(&local)
        .earliest()
        .map(|instant| instant.with_timezone(&Utc))
        .ok_or(invalid)
}

fn moment(event: &Value, instant: DateTime<Utc>, all_day: bool) -> String {
    if !all_day {
        return instant.format(INSTANT).to_string();
    }
    let midnight = instant.time() == chrono::NaiveTime::MIN;
    match zone(text(event, "originalStartTimeZone")).filter(|_| !midnight) {
        Some(zone) => instant.with_timezone(&zone).date_naive().to_string(),
        None => instant.date_naive().to_string(),
    }
}

fn content(event: &Value) -> Result<EventInput, ProviderError> {
    let all_day = event["isAllDay"].as_bool().unwrap_or(false);
    let starts = instant(&event["start"], SyncReason::MissingStart)?;
    let ends = instant(&event["end"], SyncReason::MissingEnd)?;
    let description = text(&event["body"], "content")
        .map(str::trim)
        .filter(|text| !text.is_empty());
    validate_external_event(EventInput {
        calendar_id: None,
        title: text(event, "subject").unwrap_or_default().to_owned(),
        all_day,
        starts_at: moment(event, starts, all_day),
        ends_at: moment(event, ends, all_day),
        location: text(&event["location"], "displayName").map(str::to_owned),
        description: description.map(str::to_owned),
    })
    .map_err(|failure| {
        ProviderError::malformed(match failure {
            ExternalEventError::Timestamp => SyncReason::InvalidTimestamp,
            ExternalEventError::Range => SyncReason::InvalidDateRange,
            ExternalEventError::ContentLimit => SyncReason::ProviderContentLimit,
        })
    })
}

pub(super) fn event(event: &Value) -> Result<ProviderEvent, ProviderError> {
    let id = id(event)?.to_owned();
    if event.get("@removed").is_some() {
        return Ok(tombstone(id));
    }
    let content = content(event)?;
    Ok(ProviderEvent {
        provider_event_id: id,
        etag: text(event, "@odata.etag").map(str::to_owned),
        provider_payload: payload(event, &content).to_string(),
        event: Some(content),
        deleted: false,
        recurrence: None,
        created_at: stamp(event, "createdDateTime"),
        updated_at: stamp(event, "lastModifiedDateTime"),
    })
}

fn stamp(event: &Value, name: &str) -> Option<String> {
    let value = DateTime::parse_from_rfc3339(text(event, name)?).ok()?;
    Some(value.with_timezone(&Utc).format(INSTANT).to_string())
}

fn tombstone(id: String) -> ProviderEvent {
    ProviderEvent {
        provider_event_id: id,
        etag: None,
        provider_payload: "{}".to_owned(),
        event: None,
        deleted: true,
        recurrence: None,
        created_at: None,
        updated_at: None,
    }
}

pub(super) fn occurrence(slim: &Value, master: &Value) -> Value {
    let mut merged = master.as_object().cloned().unwrap_or_default();
    for name in ["recurrence", "originalStart", "id", "@odata.etag"] {
        merged.remove(name);
    }
    for (name, value) in slim.as_object().into_iter().flatten() {
        merged.insert(name.clone(), value.clone());
    }
    if merged.get("@odata.etag").is_none()
        && let Some(etag) = master.get("@odata.etag")
    {
        merged.insert("@odata.etag".into(), etag.clone());
    }
    Value::Object(merged)
}

pub(super) fn master(value: &Value) -> Result<ProviderEvent, ProviderError> {
    let mut found = event(value)?;
    let content = found
        .event
        .as_ref()
        .ok_or(ProviderError::malformed(SyncReason::MissingStart))?;
    let mut description = payload(value, content);
    let range = &value["recurrence"]["range"];
    let zone = zone(text(range, "recurrenceTimeZone"))
        .or_else(|| zone(text(value, "originalStartTimeZone")))
        .unwrap_or(chrono_tz::UTC);
    let key = if content.all_day { "date" } else { "dateTime" };
    description["start"] = json!({ key: content.starts_at, "timeZone": zone.name() });
    description["end"] = json!({ key: content.ends_at, "timeZone": zone.name() });
    if let Some(rule) = recurrence::rule(&value["recurrence"], content.all_day, zone) {
        description["recurrence"] = json!([rule]);
        found.recurrence = Some(description["recurrence"].to_string());
    }
    found.provider_payload = description.to_string();
    Ok(found)
}
