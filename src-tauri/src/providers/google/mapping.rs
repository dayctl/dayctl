use crate::events::model::EventInput;
use crate::events::validation::ExternalEventError;
use crate::providers::{ProviderError, ProviderEvent, SyncReason};

use super::model::{GoogleEvent, GoogleEventDateTime};

pub(crate) fn map_google_event(
    event: GoogleEvent,
    free_busy: bool,
) -> Result<ProviderEvent, ProviderError> {
    if event.id.is_empty() || event.id.len() > 1024 {
        return Err(ProviderError::malformed(SyncReason::MissingEventId));
    }
    let hidden = has_hidden_details(&event);
    let mut payload = if free_busy {
        serde_json::json!({"id": &event.id, "status": &event.status, "etag": &event.etag,
            "start": &event.start, "end": &event.end, "recurringEventId": &event.recurring_event_id,
            "originalStartTime": &event.original_start_time})
    } else {
        serde_json::to_value(&event)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?
    };
    if hidden {
        payload["locked"] = true.into();
    }
    let deleted = event.status.as_deref() == Some("cancelled");
    let content = if deleted {
        None
    } else {
        let start = event
            .start
            .as_ref()
            .ok_or(ProviderError::malformed(SyncReason::MissingStart))?;
        let end = event
            .end
            .as_ref()
            .ok_or(ProviderError::malformed(SyncReason::MissingEnd))?;
        let (all_day, starts_at, ends_at) =
            map_range(start, end).ok_or(ProviderError::malformed(SyncReason::InvalidTimestamp))?;
        let visible = |text: &Option<String>| text.clone().filter(|_| !free_busy);
        let input = EventInput {
            calendar_id: None,
            title: if free_busy || hidden {
                "Busy".into()
            } else {
                event.summary.clone().unwrap_or_default()
            },
            all_day,
            starts_at,
            ends_at,
            location: visible(&event.location),
            description: visible(&event.description),
        };
        Some(
            crate::events::validation::validate_external_event(input).map_err(|failure| {
                ProviderError::malformed(match failure {
                    ExternalEventError::Timestamp => SyncReason::InvalidTimestamp,
                    ExternalEventError::Range => SyncReason::InvalidDateRange,
                    ExternalEventError::ContentLimit => SyncReason::ProviderContentLimit,
                })
            })?,
        )
    };
    let recurrence = event
        .recurrence
        .as_ref()
        .and_then(|value| serde_json::to_string(value).ok());
    Ok(ProviderEvent {
        provider_event_id: event.id,
        etag: event.etag,
        provider_payload: serde_json::to_string(&payload)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?,
        recurrence,
        event: content,
        deleted,
        created_at: event.created,
        updated_at: event.updated,
    })
}

fn has_hidden_details(event: &GoogleEvent) -> bool {
    event.status.as_deref() != Some("cancelled")
        && event.summary.is_none()
        && !event.extra.contains_key("creator")
        && matches!(
            event
                .extra
                .get("visibility")
                .and_then(|value| value.as_str()),
            Some("private" | "confidential")
        )
}

pub(crate) fn map_conflict_snapshot(raw: &str) -> Result<ProviderEvent, ProviderError> {
    let event = serde_json::from_str::<GoogleEvent>(raw)
        .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?;
    map_google_event(event, false)
}
pub(super) fn map_range(
    start: &GoogleEventDateTime,
    end: &GoogleEventDateTime,
) -> Option<(bool, String, String)> {
    match (&start.date, &end.date, &start.date_time, &end.date_time) {
        (Some(start), Some(end), None, None) => Some((true, start.clone(), end.clone())),
        (None, None, Some(start), Some(end)) => Some((
            false,
            normalize_google_timestamp(start)?,
            normalize_google_timestamp(end)?,
        )),
        _ => None,
    }
}
fn normalize_google_timestamp(value: &str) -> Option<String> {
    let timestamp =
        time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc3339)
            .ok()?
            .to_offset(time::UtcOffset::UTC);
    Some(crate::events::validation::format_timestamp(timestamp))
}
