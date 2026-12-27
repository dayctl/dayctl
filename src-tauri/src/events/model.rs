use super::sync_state::SyncState;
use serde::{Deserialize, Serialize};

use crate::recurrence::RecurrenceConfig;

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EventInput {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar_id: Option<String>,
    pub title: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub location: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub calendar_id: String,
    #[serde(flatten)]
    pub content: EventInput,

    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub read_only: bool,

    #[serde(skip_serializing_if = "Option::is_none")]
    pub occurrence: Option<ProviderOccurrence>,

    #[serde(skip_serializing_if = "Option::is_none")]
    pub sync_state: Option<SyncState>,

    #[serde(skip_serializing_if = "Option::is_none")]
    pub moving_to: Option<String>,

    #[serde(skip_serializing_if = "Option::is_none")]
    pub reminders: Option<Vec<i32>>,

    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub reminders_synced: bool,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderOccurrence {
    pub series_id: String,
    pub original_start: String,
    pub revision: String,
    pub modified: bool,

    #[serde(skip_serializing_if = "Option::is_none")]
    pub recurrence: Option<RecurrenceConfig>,

    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub pending: bool,

    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub series_only: bool,
}
