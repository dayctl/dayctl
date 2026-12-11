use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::events::model::EventInput;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StoredMutationV1 {
    Upsert { event: EventInput },
    Delete { provider_event_id: Option<String> },
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct StoredMutation {
    pub version: u8,
    pub mutation: StoredMutationV1,
}

#[derive(Clone, Debug)]
pub enum DecodedMutation {
    Versioned(StoredMutationV1),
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
                Ok(DecodedMutation::Versioned(stored.mutation))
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
