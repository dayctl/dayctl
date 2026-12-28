use super::super::requested::Requested;
use super::super::series::Details;
use crate::recurrence::RecurrenceConfig;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Scope {
    Occurrence,
    Following,
    Series,
}

#[derive(Clone, Debug)]
pub struct Target {
    pub series_id: String,
    pub original_start: String,
    pub expected_revision: String,
}

#[derive(Clone, Debug)]
pub struct Edit {
    pub details: Details,
    pub requested: Requested,
    pub recurrence: Option<RecurrenceConfig>,
    pub binding: String,
    pub confirmation: Option<String>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub series_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_series_id: Option<String>,
    pub deleted: bool,
    pub removed_exceptions: usize,
    pub revision: String,
    pub original_start: String,
}
