use super::super::*;

pub fn event(id: &str, etag: &str, title: &str) -> ProviderEvent {
    ProviderEvent {
        provider_event_id: id.into(),
        etag: Some(etag.into()),
        provider_payload: json!({ "id": id }).to_string(),
        event: Some(EventInput {
            title: title.into(),
            starts_at: "2026-12-11T09:00:00.000Z".into(),
            ends_at: "2026-12-11T10:00:00.000Z".into(),
            ..EventInput::default()
        }),
        deleted: false,
        recurrence: None,
        created_at: None,
        updated_at: None,
    }
}

pub(super) fn failure(kind: ProviderErrorKind) -> ProviderError {
    ProviderError::new(kind, SyncReason::Unavailable)
}
