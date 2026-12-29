use serde_json::Value;

use super::*;

fn patched<T: serde::de::DeserializeOwned>(base: &Value, patch: &Value) -> T {
    let mut value = base.clone();
    for (key, entry) in patch.as_object().unwrap() {
        value[key] = entry.clone();
    }
    serde_json::from_value(value).unwrap()
}

fn matches(result: Result<(), Error>, case: &Value) {
    match result {
        Ok(()) => assert!(case["error"].is_null(), "{case}"),
        Err(Error::InvalidTask(message)) => assert_eq!(case["error"], message, "{case}"),
        Err(error) => panic!("{error:?}"),
    }
}

#[test]
fn matches_the_typescript_validation_fixtures() {
    let fixtures: Value = serde_json::from_str(include_str!(
        "../../../../src/features/tasks/utils/taskValidation.fixtures.json"
    ))
    .unwrap();

    for case in fixtures["tasks"].as_array().unwrap() {
        matches(
            validation::task(&patched(&fixtures["task"], &case["patch"])),
            case,
        );
    }
    for case in fixtures["blocks"].as_array().unwrap() {
        matches(
            validation::block(&patched(&fixtures["block"], &case["patch"])),
            case,
        );
    }
    for limit in fixtures["limits"].as_array().unwrap() {
        let text = "a".repeat(limit["count"].as_u64().unwrap() as usize);
        let patch = serde_json::json!({ limit["field"].as_str().unwrap(): text });
        let task: Task = patched(&fixtures["task"], &patch);
        assert_eq!(validation::task(&task).is_ok(), limit["valid"], "{limit}");
    }
}
