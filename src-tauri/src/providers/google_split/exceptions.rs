use super::super::google::{GoogleApiError, GoogleEvent};
use super::boundary::Boundary;
use super::master::overrides;
use super::{Session, changed_elsewhere, original};
use serde_json::{Map, Value};

pub fn is_exception(instance: &GoogleEvent, master: &GoogleEvent) -> bool {
    instance.status.as_deref() == Some("cancelled")
        || overrides(instance, master).map_or(true, |changed| !changed.is_empty())
}

pub fn contains(have: &Value, want: &Value) -> bool {
    match want {
        Value::Object(want) => want
            .iter()
            .all(|(name, value)| contains(&have[name.as_str()], value)),
        Value::String(want) => have.as_str().is_some_and(|have| {
            have == want
                || matches!(
                    (Boundary::parse(have), Boundary::parse(want)),
                    (Ok(have), Ok(want)) if have.key() == want.key()
                )
        }),

        Value::Null => have.is_null() || have.as_str() == Some(""),
        other => have == other,
    }
}

pub(super) fn later_exceptions(
    session: &Session<'_>,
    old: &GoogleEvent,
    boundary: Boundary,
) -> Result<Vec<GoogleEvent>, GoogleApiError> {
    let mut found = Vec::new();
    for instance in session.instances(&old.id)? {
        if original(&instance)?.key() >= boundary.key() && is_exception(&instance, old) {
            found.push(instance);
        }
    }
    Ok(found)
}

pub(super) fn revisions(events: &[GoogleEvent]) -> Vec<(&str, Option<&str>)> {
    let mut found: Vec<_> = events
        .iter()
        .map(|event| (event.id.as_str(), event.etag.as_deref()))
        .collect();
    found.sort_unstable();
    found
}

pub(super) fn carry(
    session: &Session<'_>,
    exception: &GoogleEvent,
    old: &GoogleEvent,
    target: &GoogleEvent,
    new: &GoogleEvent,
) -> Result<(), GoogleApiError> {
    let cancelled = |event: &GoogleEvent| event.status.as_deref() == Some("cancelled");
    if cancelled(exception) {
        if cancelled(target) {
            return Ok(());
        }
        if is_exception(target, new) {
            return Err(changed_elsewhere());
        }
        return session.delete(&target.id, target.etag.as_deref());
    }
    let wanted = Value::Object(overrides(exception, old)?);
    if !cancelled(target) && contains(&serde_json::to_value(target).unwrap_or_default(), &wanted) {
        return Ok(());
    }
    if is_exception(target, new) {
        return Err(changed_elsewhere());
    }
    session.patch(&target.id, target.etag.as_deref(), &wanted)
}

pub(super) fn intended_fields(body: &Value) -> Value {
    let mut fields = Map::new();
    for name in [
        "summary",
        "description",
        "location",
        "start",
        "end",
        "recurrence",
        "extendedProperties",
    ] {
        if let Some(value) = body.get(name) {
            fields.insert(name.to_owned(), value.clone());
        }
    }
    Value::Object(fields)
}

pub(super) const CARRIED: [&str; 5] = [
    "colorId",
    "attendees",
    "reminders",
    "visibility",
    "transparency",
];
