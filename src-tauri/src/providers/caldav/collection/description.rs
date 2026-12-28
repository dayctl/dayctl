use super::{MAX_ID_BYTES, Payload, WINDOW_DAYS, viewer};
use crate::events::{model::EventInput, validation::validate_external_event};
use crate::providers::ProviderEvent;
use crate::providers::icalendar::{CalendarResource, CodecError};
use chrono::{DateTime, TimeDelta, Utc};
use serde_json::json;

pub fn events(name: &str, etag: &str, ical: &str) -> Result<Vec<ProviderEvent>, CodecError> {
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

pub(super) fn inspected(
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

pub fn describe_series(name: &str, payload: &str) -> Option<String> {
    let payload: Payload = serde_json::from_str(payload).ok()?;

    inspected(name, None, "", &payload.ical?)
        .ok()?
        .map(|found| found.provider_payload)
}

pub(super) fn event(id: String, etag: Option<String>, payload: String) -> ProviderEvent {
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

pub fn tombstone(id: String) -> ProviderEvent {
    ProviderEvent {
        deleted: true,
        ..event(id, None, "{}".to_owned())
    }
}

pub fn retained(name: &str) -> ProviderEvent {
    event(name.to_owned(), None, String::new())
}

pub fn same_content(left: &EventInput, right: &EventInput) -> bool {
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

pub(super) fn window(now: DateTime<Utc>) -> (DateTime<Utc>, DateTime<Utc>) {
    let days = TimeDelta::days(WINDOW_DAYS);

    (now - days, now + days)
}
