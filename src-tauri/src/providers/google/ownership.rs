use serde_json::Value;

use crate::providers::{ProviderError, SyncReason};

use super::GoogleEvent;

const OWNER: &str = "yelloweyCreate";

pub(in crate::providers) fn mark_owned(body: &mut Value, id: &str) {
    body["extendedProperties"]["private"][OWNER] = id.into();
}
pub(in crate::providers) fn is_owned(event: &GoogleEvent, id: &str) -> bool {
    event.id == id
        && event
            .extra
            .get("extendedProperties")
            .and_then(|properties| properties["private"][OWNER].as_str())
            == Some(id)
}
pub(crate) fn owns_created_event_payload(payload: &str, expected_id: &str) -> bool {
    serde_json::from_str::<GoogleEvent>(payload).is_ok_and(|event| is_owned(&event, expected_id))
}
pub(super) fn stable_event_id(value: &str) -> Result<String, ProviderError> {
    Ok(uuid::Uuid::parse_str(value)
        .map_err(|_| ProviderError::malformed(SyncReason::InvalidHttpRequest))?
        .simple()
        .to_string())
}
