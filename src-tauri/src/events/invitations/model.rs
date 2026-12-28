use super::Link;
use crate::database::Result;
use crate::providers::{InvitationResponse, icalendar};
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub name: Option<String>,
    pub email: Option<String>,
    pub me: bool,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attendee {
    #[serde(flatten)]
    pub person: Person,
    pub response: String,
    pub optional: bool,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredResponse {
    pub response: InvitationResponse,
    pub status: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Invitation {
    pub organizer: Option<Person>,
    pub attendees: Vec<Attendee>,
    pub meeting_url: Option<String>,
    pub response: Option<String>,
    pub stored: Option<StoredResponse>,
    pub can_respond: bool,
    pub notification_optional: bool,
    pub repeats: bool,
}

pub(super) fn described(connection: &Connection, link: &Link) -> Result<Value> {
    if !link.provider.shares_resources() {
        return Ok(link.payload.clone());
    }
    let ical = match (&link.payload["ical"], &link.payload["recurringEventId"]) {
        (Value::String(ical), _) => Some(ical.clone()),
        (_, Value::String(series)) => connection
            .query_row(
                "SELECT json_extract(provider_payload, '$.ical') FROM external_event_links
                 WHERE calendar_id = ?1 AND json_extract(provider_payload, '$.recurringEventId') = ?2
                 AND json_extract(provider_payload, '$.ical') IS NOT NULL LIMIT 1",
                [&link.calendar_id, series],
                |row| row.get(0),
            )
            .optional()?,
        _ => None,
    };
    Ok(ical
        .and_then(|ical| {
            icalendar::CalendarResource::parse(&ical)
                .ok()?
                .invitation(&link.addresses)
        })
        .unwrap_or(Value::Null))
}

pub(super) fn person(value: &Value) -> Person {
    let text = |name: &str| value[name].as_str().map(str::to_owned);
    Person {
        name: text("displayName"),
        email: text("email"),
        me: value["self"] == true,
    }
}

pub(super) fn meeting_url(payload: &Value) -> Option<String> {
    payload["hangoutLink"]
        .as_str()
        .or_else(|| {
            payload["conferenceData"]["entryPoints"]
                .as_array()?
                .iter()
                .find(|entry| entry["entryPointType"] == "video")?["uri"]
                .as_str()
        })
        .filter(|link| link.starts_with("https://"))
        .map(str::to_owned)
}
