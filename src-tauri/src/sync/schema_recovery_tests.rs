mod reports;
mod writes;

use std::sync::Arc;

use serde_json::{Value, json};
use tiny_http::{Method, Response, Server};

use super::engine::{SyncEngine, SyncOutcome};
use super::google_instance_tests::{all_day_instance, instance, page, serve, visible};
use crate::database::Database;
use crate::database::tests::drift::legacy;
use crate::events::model::EventInput;
use crate::providers::google::GoogleApi;
use crate::providers::{StoredMutation, StoredMutationV1};

fn recovered_engine(base: &str, version: usize) -> (Arc<Database>, SyncEngine, String, impl Drop) {
    let fixture = legacy(version);
    fixture
        .database
        .raw()
        .execute_batch("DELETE FROM sync_outbox;")
        .unwrap();
    let database = Arc::new(Database::new(fixture.database.path()));
    let api = GoogleApi::with_base_url(base, false).unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    (database, engine, fixture.account_id, fixture.database)
}

fn plain(id: &str, summary: &str) -> Value {
    json!({"id": id, "etag": id, "status": "confirmed", "summary": summary,
        "start": {"dateTime": "2026-12-14T12:00:00Z"}, "end": {"dateTime": "2026-12-14T13:00:00Z"}})
}

fn cursor_counts(database: &Database) -> (i64, i64) {
    database
        .with(|connection| {
            Ok(connection.query_row(
                "SELECT sum(sync_token LIKE 'next-%'), sum(failure_count) FROM calendar_sync_state",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?)
        })
        .unwrap()
}

fn run_with_trigger(
    trigger: &str,
    pages: Vec<(&'static str, String)>,
) -> super::engine::SyncReport {
    let (base, worker) = serve(pages);
    let (database, engine, account, fixture) = recovered_engine(&base, 12);
    database.with(|_| Ok(())).unwrap();
    database
        .with(|connection| Ok(connection.execute_batch(trigger)?))
        .unwrap();

    let report = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    worker.join().unwrap();
    drop(fixture);
    report
}
