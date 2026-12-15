use serde_json::Value;

use crate::events::model::EventInput;
use crate::providers::{
    DecodedMutation, ProviderError, ProviderEvent, StoredMutation, StoredMutationV1, SyncReason,
};

use super::GoogleProvider;
use super::mapping::{map_conflict_snapshot, map_range};
use super::model::GoogleEventDateTime;

impl GoogleProvider {
    pub(super) fn decode_mutation(&self, raw: &str) -> Result<StoredMutationV1, ProviderError> {
        match StoredMutation::decode(raw)
            .map_err(|_| ProviderError::malformed(SyncReason::InvalidJson))?
        {
            DecodedMutation::Versioned(mutation) => Ok(*mutation),
            DecodedMutation::LegacyGoogle(value) => {
                if let Some(id) = value.get("providerEventId").and_then(Value::as_str) {
                    return Ok(StoredMutationV1::delete(Some(id.to_owned())));
                }
                let boundary = |name: &str| {
                    value
                        .get(name)
                        .cloned()
                        .and_then(|value| serde_json::from_value::<GoogleEventDateTime>(value).ok())
                        .ok_or(ProviderError::malformed(SyncReason::InvalidTimestamp))
                };
                let (all_day, starts_at, ends_at) =
                    map_range(&boundary("start")?, &boundary("end")?)
                        .ok_or(ProviderError::malformed(SyncReason::InvalidTimestamp))?;
                Ok(StoredMutationV1::upsert(EventInput {
                    title: value
                        .get("summary")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_owned(),
                    description: value
                        .get("description")
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                    location: value
                        .get("location")
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                    all_day,
                    starts_at,
                    ends_at,
                    ..EventInput::default()
                }))
            }
        }
    }
    pub(super) fn decode_event_snapshot(&self, raw: &str) -> Result<ProviderEvent, ProviderError> {
        map_conflict_snapshot(raw)
    }
}
