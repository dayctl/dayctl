use super::{DisconnectOperation, DisconnectRegistry, DisconnectStage};

#[test]
fn cancellation_wins_before_irreversible_work_begins() {
    let operation = DisconnectOperation::new("request-one".to_owned());
    operation.stage(DisconnectStage::PreparingDisconnect);

    assert!(operation.cancel());
    assert!(operation.is_cancelled());
    assert!(!operation.begin_irreversible_work());
}

#[test]
fn cancellation_is_refused_after_irreversible_work_begins() {
    let operation = DisconnectOperation::new("request-one".to_owned());
    operation.stage(DisconnectStage::PreparingDisconnect);

    assert!(operation.begin_irreversible_work());
    assert!(!operation.cancel());
}

#[test]
fn only_one_disconnect_can_run_for_an_account() {
    let registry = DisconnectRegistry::default();
    let first = registry.begin("request-one".to_owned(), "account-one");

    assert!(first.is_ok());
    assert!(
        registry
            .begin("request-two".to_owned(), "account-one")
            .is_err()
    );
}
