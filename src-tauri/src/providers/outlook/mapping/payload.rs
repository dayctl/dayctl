use super::{moment, text};
use crate::events::model::EventInput;
use chrono::{DateTime, Utc};
use serde_json::{Map, Value, json};

pub(super) fn person(value: &Value) -> Option<Map<String, Value>> {
    let address = &value["emailAddress"];
    let email = text(address, "address")?;
    let mut person = Map::new();
    person.insert("email".into(), email.into());
    if let Some(name) = text(address, "name").filter(|name| *name != email) {
        person.insert("displayName".into(), name.into());
    }
    Some(person)
}

pub(super) fn response(value: Option<&str>) -> &'static str {
    match value {
        Some("accepted" | "organizer") => "accepted",
        Some("tentativelyAccepted") => "tentative",
        Some("declined") => "declined",
        _ => "needsAction",
    }
}

pub(super) fn payload(event: &Value, content: &EventInput) -> Value {
    let mut payload = json!({ "event": content });
    let organized = event["isOrganizer"].as_bool().unwrap_or(true);
    let attendees: Vec<Value> = event["attendees"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|attendee| {
            let mut found = person(attendee)?;
            found.insert(
                "responseStatus".into(),
                response(attendee["status"]["response"].as_str()).into(),
            );
            if attendee["type"] == "optional" {
                found.insert("optional".into(), true.into());
            }
            Some(Value::Object(found))
        })
        .collect();
    if !attendees.is_empty() || !organized {
        if let Some(mut organizer) = person(&event["organizer"]) {
            organizer.insert("self".into(), organized.into());
            payload["organizer"] = organizer.into();
        }
        payload["attendees"] = attendees.into();
        payload["locked"] = true.into();
        if !organized {
            payload["selfResponse"] = response(event["responseStatus"]["response"].as_str()).into();
        }
    }
    let link = text(&event["onlineMeeting"], "joinUrl").or_else(|| text(event, "onlineMeetingUrl"));
    if let Some(link) = link.filter(|link| link.starts_with("https://")) {
        payload["hangoutLink"] = link.into();
    }
    if event["isReminderOn"] == true
        && let Some(minutes) = event["reminderMinutesBeforeStart"].as_u64()
    {
        payload["reminders"] = json!({
            "useDefault": false,
            "overrides": [{ "method": "popup", "minutes": minutes }],
        });
    }
    if let Some(key) = text(event, "transactionId") {
        payload["transactionId"] = key.into();
    }
    if let Some(series) = text(event, "seriesMasterId") {
        let key = if content.all_day { "date" } else { "dateTime" };
        let original = text(event, "originalStart")
            .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
            .map_or_else(
                || content.starts_at.clone(),
                |value| moment(event, value.with_timezone(&Utc), content.all_day),
            );
        payload["recurringEventId"] = series.into();
        payload["originalStartTime"] = json!({ key: original });
    }
    payload
}
