use serde_json::Value;

use crate::events::model::EventInput;
#[cfg(test)]
use crate::providers::{DecodedMutation, StoredMutation, StoredMutationV1};
use crate::providers::{EventChange, EventField, NewRecurrence};

pub(in crate::providers) fn add_recurrence(
    body: &mut Value,
    event: &EventInput,
    recurrence: &NewRecurrence,
) {
    let times = encode_event(&EventChange {
        event: event.clone(),
        changed: Some(vec![EventField::Time]),
        recurrence: None,
    });
    for side in ["start", "end"] {
        body[side] = times[side].clone();
        body[side]["timeZone"] = recurrence.time_zone.clone().into();
    }
    body["recurrence"] = recurrence.rules.clone().into();
}
pub(in crate::providers) fn encode_event(change: &EventChange) -> Value {
    let event = &change.event;
    let (key, unused) = if event.all_day {
        ("date", "dateTime")
    } else {
        ("dateTime", "date")
    };
    let mut body = serde_json::Map::new();
    if change.includes(EventField::Title) {
        body.insert("summary".into(), event.title.clone().into());
    }
    if change.includes(EventField::Description) {
        body.insert("description".into(), event.description.clone().into());
    }
    if change.includes(EventField::Location) {
        body.insert("location".into(), event.location.clone().into());
    }
    if change.includes(EventField::Time) {
        body.insert(
            "start".into(),
            serde_json::json!({key: event.starts_at, unused: null}),
        );
        body.insert(
            "end".into(),
            serde_json::json!({key: event.ends_at, unused: null}),
        );
    }
    Value::Object(body)
}
pub(super) fn encode_new_event(event: &EventInput, recurrence: Option<&NewRecurrence>) -> Value {
    let mut body = encode_event(&EventChange {
        event: event.clone(),
        changed: None,
        recurrence: None,
    });
    if event.title.is_empty() {
        body.as_object_mut().map(|body| body.remove("summary"));
    }
    if let Some(recurrence) = recurrence {
        add_recurrence(&mut body, event, recurrence);
    }
    body
}

#[cfg(test)]
pub(crate) fn encode_mutation(raw: &str) -> Result<Value, ()> {
    match StoredMutation::decode(raw).map_err(|_| ())? {
        DecodedMutation::LegacyGoogle(value) => Ok(value),
        DecodedMutation::Versioned(mutation) => Ok(match *mutation {
            StoredMutationV1::Delete {
                provider_event_id, ..
            } => serde_json::json!({"providerEventId": provider_event_id}),
            StoredMutationV1::Upsert { event, .. } => encode_new_event(&event, None),
            StoredMutationV1::Occurrence { .. } | StoredMutationV1::Move { .. } => return Err(()),
        }),
    }
}
