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

#[test]
fn production_sync_succeeds_on_recovered_databases_without_resetting_cursors() {
    for version in [10, 12] {
        let monthly = [
            instance("monthly", "2026-12-14", "Rent", 9, 0),
            instance("monthly", "2027-01-14", "Rent", 9, 0),
        ];
        let yearly = [
            all_day_instance("yearly", "2026-12-20", "Anniversary", "2026-12-21"),
            all_day_instance("yearly", "2027-12-20", "Anniversary", "2027-12-21"),
        ];
        let timed = [
            instance("weekly", "2026-12-16", "Review", 14, 30),
            plain("plain", "Lunch"),
        ];
        let (base, worker) = serve(vec![
            ("syncToken=", page(&monthly, None, Some("next-1"))),
            ("syncToken=", page(&yearly, None, Some("next-2"))),
            ("syncToken=", page(&timed, None, Some("next-3"))),
        ]);
        let (database, engine, account, _fixture) = recovered_engine(&base, version);

        let report = engine
            .sync_account_with_credential(&account, "token")
            .unwrap();

        worker.join().unwrap();
        assert_eq!(report.outcome, SyncOutcome::Successful, "version {version}");
        assert!(report.failures.is_empty());
        assert_eq!((report.full_syncs, report.incremental_syncs), (0, 3));
        assert_eq!(report.inserted, 6);
        assert_eq!(cursor_counts(&database), (3, 0));
        let titles = visible(&database, "2026-12-14", "2027-01-20", "UTC");
        for title in ["Rent", "Anniversary", "Review", "Lunch"] {
            assert!(titles.iter().any(|(found, _)| found == title), "{title}");
        }
        let yearly_instances = visible(&database, "2027-12-19", "2027-12-22", "UTC");
        assert_eq!(yearly_instances.len(), 1);
    }
}

#[test]
fn an_account_level_database_error_is_reported_with_its_stage_and_category() {
    let (database, engine, _account, _fixture) = recovered_engine("http://127.0.0.1:1/", 12);
    database.with(|_| Ok(())).unwrap();
    database
        .with(|connection| {
            connection.execute_batch(
                "PRAGMA legacy_alter_table = ON;
                 ALTER TABLE accounts RENAME COLUMN provider_authority TO authority_drifted;",
            )?;
            Ok(())
        })
        .unwrap();

    let report = engine.sync_all_connected().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert!(!report.sqlite_committed);
    assert_eq!(report.failures.len(), 1);
    assert_eq!(report.failures[0].stage, "load account");
    assert_eq!(report.failures[0].code, "STORAGE_FAILED");
}

fn outbox_rows(connection: &rusqlite::Connection) -> Vec<String> {
    let mut statement = connection
        .prepare(
            "SELECT id || operation || event_id || mutation || status || ifnull(base_etag, '')
             FROM sync_outbox ORDER BY id",
        )
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

fn upsert(title: &str) -> String {
    StoredMutation::encode(StoredMutationV1::Upsert {
        event: EventInput {
            title: title.to_owned(),
            starts_at: "2026-12-08T09:00:00.000Z".to_owned(),
            ends_at: "2026-12-08T10:00:00.000Z".to_owned(),
            ..EventInput::default()
        },
    })
    .unwrap()
}

fn remote(id: &str, etag: &str) -> String {
    json!({"id": id, "etag": etag, "status": "confirmed", "summary": "Sent",
        "start": {"dateTime": "2026-12-08T09:00:00Z"}, "end": {"dateTime": "2026-12-08T10:00:00Z"}})
    .to_string()
}

/// Answers the given number of requests in any order and returns the writes.
fn serve_writes(requests: usize) -> (String, std::thread::JoinHandle<Vec<String>>) {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = std::thread::spawn(move || {
        let mut writes = Vec::new();
        for _ in 0..requests {
            let mut request = server
                .recv_timeout(std::time::Duration::from_secs(5))
                .unwrap()
                .expect("expected another request");
            let method = request.method().clone();
            let mut body = String::new();
            request.as_reader().read_to_string(&mut body).unwrap();
            let response = match method {
                Method::Post => {
                    writes.push("create".to_owned());
                    let sent: Value = serde_json::from_str(&body).unwrap();
                    Response::from_string(remote(sent["id"].as_str().unwrap(), "c1"))
                }
                Method::Patch => {
                    writes.push("update".to_owned());
                    Response::from_string(remote("provider-event", "etag-2"))
                }
                Method::Delete => {
                    writes.push("delete".to_owned());
                    Response::from_string("").with_status_code(204)
                }
                _ if request.url().contains("/events/") => {
                    Response::from_string("{}").with_status_code(404)
                }
                _ => Response::from_string(page(&[], None, Some("next"))),
            };
            request.respond(response).unwrap();
        }
        writes.sort();
        writes
    });
    (format!("http://{address}/calendar/v3/"), worker)
}

#[test]
fn queued_changes_survive_recovery_and_are_then_sent() {
    let fixture = legacy(12);
    let drifted = fixture.database.raw();
    for (operation, etag, mutation) in [
        ("create", None, upsert("Sent")),
        ("update", Some("etag-1"), upsert("Sent")),
        (
            "delete",
            Some("etag-9"),
            StoredMutation::encode(StoredMutationV1::Delete {
                provider_event_id: Some("remote-delete".to_owned()),
            })
            .unwrap(),
        ),
    ] {
        drifted
            .execute(
                "UPDATE sync_outbox SET mutation = ?2, base_etag = ?3 WHERE operation = ?1",
                rusqlite::params![operation, mutation, etag],
            )
            .unwrap();
    }
    let queued = outbox_rows(&drifted);
    drop(drifted);
    let database = Arc::new(Database::new(fixture.database.path()));
    database.with(|_| Ok(())).unwrap();
    assert_eq!(outbox_rows(&fixture.database.raw()), queued);
    let (base, worker) = serve_writes(7);
    let api = GoogleApi::with_base_url(&base, false).unwrap();
    let engine = SyncEngine::with_api(database, api);

    let report = engine
        .sync_account_with_credential(&fixture.account_id, "token")
        .unwrap();

    assert_eq!(worker.join().unwrap(), ["create", "delete", "update"]);
    assert_eq!(report.outcome, SyncOutcome::Successful);
    assert!(outbox_rows(&fixture.database.raw()).is_empty());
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

#[test]
fn a_status_read_failure_keeps_the_report_of_committed_changes() {
    let pages = ["next-1", "next-2", "next-3"]
        .map(|token| {
            let event = [plain(token, "Lunch")];
            ("syncToken=", page(&event, None, Some(token)))
        })
        .to_vec();

    let report = run_with_trigger(
        "CREATE TRIGGER unreadable AFTER UPDATE OF sync_token ON calendar_sync_state
         BEGIN
             UPDATE calendar_sync_state SET last_error_code = CAST(x'ff' AS TEXT)
             WHERE calendar_id = NEW.calendar_id;
         END;",
        pages,
    );

    assert!(report.changed && report.sqlite_committed);
    assert_eq!(report.inserted, 3);
    assert!(
        report
            .failures
            .iter()
            .all(|failure| failure.stage == "read status")
    );
    assert_eq!(report.failures.len(), 3);
}

#[test]
fn failing_to_save_an_error_status_keeps_the_original_error() {
    let pages = vec![("syncToken=", "not json".to_owned()); 3];

    let report = run_with_trigger(
        "CREATE TRIGGER unsaved BEFORE UPDATE OF failure_count ON calendar_sync_state
         BEGIN SELECT RAISE(ABORT, 'no'); END;",
        pages,
    );

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(report.failures.len(), 3);
    assert!(report.failures.iter().all(|failure| {
        failure.stage == "synchronize calendar" && failure.code != "STORAGE_FAILED"
    }));
}
