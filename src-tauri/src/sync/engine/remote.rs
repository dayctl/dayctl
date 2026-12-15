use super::super::repository::RemoteEvent;
use crate::providers::ProviderEvent;

pub(super) fn provider_event_to_remote(event: &ProviderEvent) -> RemoteEvent {
    RemoteEvent {
        provider_event_id: event.provider_event_id.clone(),
        etag: event.etag.clone(),
        payload: event.provider_payload.clone(),
        recurrence: event.recurrence.clone(),
        content: event.event.clone(),
        deleted: event.deleted,
        created_at: event.created_at.clone(),
        updated_at: event.updated_at.clone(),
    }
}
