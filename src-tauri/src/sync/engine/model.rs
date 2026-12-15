use serde::Serialize;

use super::super::failure::SyncFailure;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub account_id: String,
    pub calendar_id: String,
    pub last_success_at: Option<String>,
    pub last_attempt_at: Option<String>,
    pub error: Option<String>,
    pub pending_count: u32,
    pub conflict_count: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncOutcome {
    Successful,
    PartiallySuccessful,
    Failed,
    Deferred,
    Coalesced,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub outcome: SyncOutcome,
    pub accounts_processed: usize,
    pub statuses: Vec<SyncStatus>,
    pub changed: bool,
    pub sqlite_committed: bool,
    pub inserted: usize,
    pub updated: usize,
    pub deleted: usize,
    pub full_syncs: usize,
    pub incremental_syncs: usize,
    pub successful_calendars: usize,
    pub deferred_calendars: usize,
    #[serde(skip)]
    pub failures: Vec<SyncFailure>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionResult {
    pub queued: bool,
    pub changed: bool,
}

pub(crate) fn empty_report(outcome: SyncOutcome) -> SyncReport {
    SyncReport {
        outcome,
        accounts_processed: 0,
        statuses: Vec::new(),
        changed: false,
        sqlite_committed: false,
        inserted: 0,
        updated: 0,
        deleted: 0,
        full_syncs: 0,
        incremental_syncs: 0,
        successful_calendars: 0,
        deferred_calendars: 0,
        failures: Vec::new(),
    }
}
