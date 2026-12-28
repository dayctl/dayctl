use crate::events::model::EventInput;
use crate::providers::ProviderId;
use serde::Serialize;

#[derive(Clone, Debug)]
pub struct SyncTarget {
    pub account_id: String,
    pub calendar_id: String,
    pub provider_calendar_id: String,
    pub provider: ProviderId,
    pub access_level: String,
    pub sync_token: Option<String>,
    pub generation: i64,
    pub retry_after: Option<String>,
}

#[derive(Clone, Debug)]
pub struct RemoteEvent {
    pub provider_event_id: String,
    pub etag: Option<String>,
    pub payload: String,
    pub recurrence: Option<String>,
    pub content: Option<EventInput>,
    pub deleted: bool,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

impl RemoteEvent {
    pub fn removed(provider_event_id: String) -> Self {
        Self {
            provider_event_id,
            etag: None,
            payload: "{}".to_owned(),
            recurrence: None,
            content: None,
            deleted: true,
            created_at: None,
            updated_at: None,
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct EventChanges {
    pub inserted: usize,
    pub updated: usize,
    pub deleted: usize,
}

impl EventChanges {
    pub fn add(&mut self, other: Self) {
        self.inserted += other.inserted;
        self.updated += other.updated;
        self.deleted += other.deleted;
    }
}

#[derive(Clone, Debug)]
pub struct OutboxItem {
    pub id: String,
    pub account_id: String,
    pub calendar_id: String,
    pub provider_calendar_id: String,
    pub provider: ProviderId,
    pub event_id: String,
    pub provider_event_id: Option<String>,
    pub operation: String,
    pub base_etag: Option<String>,
    pub base_payload: Option<String>,
    pub mutation: String,

    pub progress: Option<String>,
    pub attempt_count: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictLocal {
    pub content: EventInput,
    pub deleted: bool,
}
