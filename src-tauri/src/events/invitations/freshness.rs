use super::super::model::EventInput;
use super::super::repository::find;
use crate::database::Result;
use rusqlite::{Connection, OptionalExtension};
use serde_json::{Value, json};

pub(super) fn essence(content: &EventInput, recurrence: Value) -> Value {
    json!({
        "allDay": content.all_day,
        "startsAt": content.starts_at,
        "endsAt": content.ends_at,
        "location": content.location,
        "recurrence": recurrence,
    })
}

pub(super) fn state(connection: &Connection, event_id: &str) -> Result<Value> {
    let recurrence: Option<String> = connection
        .query_row(
            "SELECT json_extract(m.payload, '$.recurrence') FROM external_event_links l
             JOIN series_masters m ON m.calendar_id = l.calendar_id
               AND m.provider_event_id = json_extract(l.provider_payload, '$.recurringEventId')
             WHERE l.event_id = ?1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    Ok(essence(
        &find(connection, event_id)?.content,
        recurrence.into(),
    ))
}

pub fn unchanged(base: &Value, current: &Value) -> bool {
    ["allDay", "startsAt", "endsAt", "location"]
        .iter()
        .all(|key| base[key] == current[key])
        && (base["recurrence"].is_null()
            || current["recurrence"].is_null()
            || base["recurrence"] == current["recurrence"])
}
