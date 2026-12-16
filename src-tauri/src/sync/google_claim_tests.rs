use std::sync::Arc;

use super::engine::SyncEngine;
use super::google_mutation_tests::Fixture;
use super::repository::{self, OutboxItem};
use crate::database::Database;
use crate::providers::google::GoogleApi;

const PROCESSING: &str = "SELECT count(*) FROM sync_outbox WHERE status = 'processing'";

fn claimed(fixture: &Fixture) -> OutboxItem {
    fixture
        .database
        .with(|connection| {
            let target = repository::targets(connection, &fixture.account)?.remove(0);
            let item = repository::pending_outbox(connection, &target)?.remove(0);
            Ok(repository::claim_outbox(connection, &item)?.unwrap())
        })
        .unwrap()
}

fn posts(fixture: &Fixture) -> usize {
    let remote = fixture.google.remote.lock().unwrap();
    remote.requests.iter().filter(|it| *it == "POST").count()
}

#[test]
fn opening_another_database_does_not_reclaim_an_active_claim() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    let item = claimed(&fixture);

    let other = Database::new(fixture.database_path());
    other.with(|_| Ok(())).unwrap();

    assert_eq!(fixture.count(PROCESSING), 1);
    assert!(
        other
            .with(|connection| repository::claim_outbox(connection, &item))
            .unwrap()
            .is_none()
    );
}

#[test]
fn an_engine_on_another_connection_does_not_send_an_active_claim() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    claimed(&fixture);
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    let other = SyncEngine::with_api(Arc::new(Database::new(fixture.database_path())), api);

    other
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();

    assert_eq!(posts(&fixture), 0);
    assert_eq!(fixture.count(PROCESSING), 1);
}

#[test]
fn an_operation_interrupted_by_a_restart_is_sent_once() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    claimed(&fixture);

    let restarted = Arc::new(Database::owning_process(fixture.database_path()));
    restarted.with(|_| Ok(())).unwrap();
    assert_eq!(fixture.count(PROCESSING), 0);
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    let engine = SyncEngine::with_api(restarted, api);
    engine
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();
    engine
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();

    assert_eq!(posts(&fixture), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
}
