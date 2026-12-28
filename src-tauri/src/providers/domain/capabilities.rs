use super::identity::ProviderId;
use serde::Serialize;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderCapabilities {
    pub calendar_discovery: bool,
    pub incremental_sync: bool,
    pub conditional_updates: bool,
    pub conditional_deletes: bool,
    pub idempotent_creation: bool,
    pub rename_calendars: bool,
    pub move_events: bool,
    pub respond_to_invitations: bool,
    pub list_access: bool,
    pub manage_access: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderAvailability {
    pub available: bool,
    pub reason: Option<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub provider: ProviderId,
    pub availability: ProviderAvailability,
    pub capabilities: ProviderCapabilities,
}
