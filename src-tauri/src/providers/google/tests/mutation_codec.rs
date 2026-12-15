use crate::events::model::EventInput;
use crate::providers::google::encode_mutation;
use crate::providers::{StoredMutation, StoredMutationV1};

#[test]
fn mutation_adapter_encodes_domain_values_and_preserves_legacy_google_json() {
    let stored = StoredMutation::encode(StoredMutationV1::Upsert {
        changed: None,
        recurrence: None,
        series: None,
        event: EventInput {
            title: "Domain event".to_owned(),
            all_day: true,
            starts_at: "2026-12-01".to_owned(),
            ends_at: "2026-12-03".to_owned(),
            ..EventInput::default()
        },
    })
    .unwrap();
    let encoded = encode_mutation(&stored).unwrap();
    assert_eq!(encoded["summary"], "Domain event");
    assert_eq!(encoded["start"]["date"], "2026-12-01");
    assert_eq!(encoded["end"]["date"], "2026-12-03");
    let legacy = encode_mutation(r#"{"summary":"legacy","start":{"date":"2026-12-01"}}"#).unwrap();
    assert_eq!(legacy["summary"], "legacy");
}
