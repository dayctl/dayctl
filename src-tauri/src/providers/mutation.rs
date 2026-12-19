use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::events::model::EventInput;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StoredMutationV1 {
    Upsert {
        event: EventInput,

        #[serde(default, skip_serializing_if = "Option::is_none")]
        changed: Option<Vec<EventField>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        recurrence: Option<NewRecurrence>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        series: Option<SeriesChange>,
    },
    Delete {
        provider_event_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        series: Option<SeriesChange>,
    },
    Move {
        destination_calendar_id: String,
        destination_provider_calendar_id: String,
    },
    Occurrence {
        original_start: String,
        original: String,
        previous: EventInput,
        change: Option<EventInput>,
    },
}

impl StoredMutationV1 {
    pub fn upsert(event: EventInput) -> Self {
        Self::Upsert {
            event,
            changed: None,
            recurrence: None,
            series: None,
        }
    }

    pub fn delete(provider_event_id: Option<String>) -> Self {
        Self::Delete {
            provider_event_id,
            series: None,
        }
    }

    pub const fn series(&self) -> Option<&SeriesChange> {
        match self {
            Self::Upsert { series, .. } | Self::Delete { series, .. } => series.as_ref(),
            Self::Occurrence { .. } | Self::Move { .. } => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum EventField {
    Title,
    Description,
    Location,
    Time,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct NewRecurrence {
    pub rules: Vec<String>,
    pub time_zone: String,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SeriesScope {
    Following,
    Series,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct SeriesChange {
    pub scope: SeriesScope,

    pub previous_starts_at: String,

    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rules: Option<Vec<String>>,
}

#[derive(Clone, Copy, Debug)]
pub struct SeriesOperation<'a> {
    pub calendar_id: &'a str,
    pub instance_id: &'a str,

    pub change: Option<&'a EventChange>,
    pub series: &'a SeriesChange,
    pub if_match: &'a str,
    pub idempotency_key: &'a str,

    pub progress: Option<&'a str>,
}

#[derive(Clone, Debug)]
pub struct EventChange {
    pub event: EventInput,
    pub changed: Option<Vec<EventField>>,
    pub recurrence: Option<NewRecurrence>,
}

impl EventChange {
    pub fn includes(&self, field: EventField) -> bool {
        self.changed
            .as_ref()
            .is_none_or(|changed| changed.contains(&field))
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct StoredMutation {
    pub version: u8,
    pub mutation: StoredMutationV1,
}

#[derive(Clone, Debug)]
pub enum DecodedMutation {
    Versioned(Box<StoredMutationV1>),
    LegacyGoogle(Value),
}

impl StoredMutation {
    pub fn encode(mutation: StoredMutationV1) -> Result<String, serde_json::Error> {
        serde_json::to_string(&Self {
            version: 1,
            mutation,
        })
    }

    pub fn decode(raw: &str) -> Result<DecodedMutation, serde_json::Error> {
        let value: Value = serde_json::from_str(raw)?;
        match value.get("version") {
            None => Ok(DecodedMutation::LegacyGoogle(value)),
            Some(version) if version.as_u64() == Some(1) => {
                let stored: Self = serde_json::from_value(value)?;
                Ok(DecodedMutation::Versioned(Box::new(stored.mutation)))
            }
            Some(_) => Err(<serde_json::Error as serde::de::Error>::custom(
                "Unsupported mutation version",
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{DecodedMutation, StoredMutation};

    #[test]
    fn legacy_google_mutations_remain_decodable() {
        let decoded =
            StoredMutation::decode(r#"{"summary":"legacy","start":{"date":"2026-12-01"}}"#)
                .unwrap();
        match decoded {
            DecodedMutation::LegacyGoogle(value) => assert_eq!(value["summary"], "legacy"),
            DecodedMutation::Versioned(_) => panic!("legacy payload was reinterpreted"),
        }
    }

    #[test]
    fn unsupported_mutation_versions_are_rejected() {
        for version in ["2", "0", "null", "\"1\""] {
            let raw = format!(r#"{{"version":{version},"mutation":{{}}}}"#);

            assert!(StoredMutation::decode(&raw).is_err());
        }
    }
}
