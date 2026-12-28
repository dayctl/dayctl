use super::super::model::Event;
use super::super::series::Series;
use super::super::sync_state::SyncState;
use crate::recurrence::{self, RecurrenceConfig};
use crate::reminders::store::SeriesReminders;
use serde::{Serialize, ser::SerializeStruct};
use std::collections::HashMap;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OccurrenceRef {
    pub id: String,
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

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RangeItem {
    pub event: Event,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub occurrence: Option<OccurrenceRef>,
}

#[derive(Debug, PartialEq)]
pub struct FailedSeries {
    pub series_id: String,
    pub calendar_id: String,
    pub error: recurrence::Error,
}

impl Serialize for FailedSeries {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        use recurrence::Error::{Invalid, Limit, Unsupported};
        let (kind, message) = match self.error {
            Invalid(message) => ("invalid", message),
            Unsupported(message) => ("unsupported", message),
            Limit(message) => ("limit", message),
        };
        let mut state = serializer.serialize_struct("FailedSeries", 3)?;
        state.serialize_field("seriesId", &self.series_id)?;
        state.serialize_field("calendarId", &self.calendar_id)?;
        state.serialize_field(
            "error",
            &serde_json::json!({ "kind": kind, "message": message }),
        )?;
        state.end()
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RangeResult {
    pub items: Vec<RangeItem>,
    pub failed: Vec<FailedSeries>,
}

pub struct Snapshot {
    pub(super) events: Vec<Event>,
    pub(super) series: Vec<Stored>,

    pub(super) pending: Vec<String>,
    pub(super) series_only: Vec<String>,
    pub(super) states: HashMap<String, SyncState>,
    pub(super) reminders: HashMap<String, SeriesReminders>,
}

pub(super) enum Stored {
    Ready(Box<Series>),
    Failed(FailedSeries),
}
