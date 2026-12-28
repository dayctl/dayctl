use super::super::diagnostics::SyncReason;
use crate::calendars::model::AccessLevel;
use crate::events::model::EventInput;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProviderCalendar {
    pub provider_calendar_id: String,
    pub name: String,
    pub access_level: AccessLevel,
    pub color: Option<String>,
    pub rename_scope: Option<crate::calendars::model::RenameScope>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SyncCursor(pub String);

#[derive(Clone, Debug)]
pub struct ProviderEvent {
    pub provider_event_id: String,
    pub etag: Option<String>,
    pub provider_payload: String,
    pub event: Option<EventInput>,
    pub deleted: bool,
    pub recurrence: Option<String>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Clone, Debug)]
pub struct SyncPage {
    pub events: Vec<ProviderEvent>,
    pub next_page: Option<String>,
    pub next_cursor: Option<SyncCursor>,
    pub default_reminders: Option<String>,

    pub rejected: Vec<SyncReason>,
    pub replaced_series: Vec<String>,
}
