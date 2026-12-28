use serde::{Deserialize, Serialize};

use crate::events::model::EventInput;
use crate::providers::{ProviderId, SeriesScope};

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictResolution {
    KeepLocal,
    #[serde(alias = "useGoogle")]
    UseRemote,
    KeepBoth,
    Retry,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictKind {
    UpdatedOnBoth,
    LocalUpdateRemoteDelete,
    LocalDeleteRemoteUpdate,
    DeletedOnBoth,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictState {
    Open,
    Queued,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSummary {
    pub id: String,
    pub revision: String,
    pub account_id: String,
    pub account_email: String,
    pub calendar_id: String,
    pub calendar_name: String,
    pub title: String,
    pub kind: ConflictKind,
    pub state: ConflictState,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictEvent {
    pub title: String,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub location: Option<String>,
    pub description: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictDetails {
    pub summary: ConflictSummary,
    pub local: Option<ConflictEvent>,
    pub remote: Option<ConflictEvent>,
    pub local_deleted: bool,
    pub remote_deleted: bool,
    pub can_keep_local: bool,
    pub can_use_google: bool,
    pub can_use_remote: bool,
    pub can_keep_both: bool,
    pub move_destination: Option<String>,
    pub series_scope: Option<SeriesScope>,
    pub partly_applied: bool,
}

#[derive(Clone, Debug)]
pub(crate) struct ConflictRecord {
    pub id: String,
    pub account_id: String,
    pub calendar_id: String,
    pub event_id: String,
    pub revision: String,
    pub event_updated_at: String,
    pub remote_etag: Option<String>,
    pub remote_value: Option<String>,
    pub provider_calendar_id: String,
    pub provider: ProviderId,
    pub access_level: String,
    pub account_status: String,
    pub provider_event_id: Option<String>,
    pub outbox_id: Option<String>,
    pub resolution_status: String,
}

impl From<EventInput> for ConflictEvent {
    fn from(value: EventInput) -> Self {
        Self {
            title: value.title,
            all_day: value.all_day,
            starts_at: value.starts_at,
            ends_at: value.ends_at,
            location: value.location,
            description: value.description,
        }
    }
}
