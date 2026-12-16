use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Barrier};
use std::thread;

use serde_json::json;

use super::conflicts::ConflictResolution;
use super::engine::SyncEngine;
use super::google_mutation_tests::{Fixture, input, remote_id};
use super::google_series_tests::{delete, edit, exceptions, resolve, retry, series};
use crate::accounts::credentials::{CredentialError, CredentialStore};
use crate::accounts::token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher};
use crate::database::Database;
use crate::providers::google::GoogleApi;

const CONFLICTS: &str = "SELECT count(*) FROM sync_conflicts";

fn lose_first_response(fixture: &Fixture) {
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
}

#[test]
fn an_unmarked_event_with_equal_content_is_not_adopted() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    let id = remote_id(&event);
    fixture.google.seed(json!({"id": id, "summary": "Draft",
        "start": {"dateTime": "2026-12-14T09:00:00.000Z"},
        "end": {"dateTime": "2026-12-14T10:00:00.000Z"}}));
    let before = fixture.google.event(&id);

    fixture.sync();

    assert_eq!(fixture.google.event(&id), before);
    assert_eq!(fixture.count(CONFLICTS), 1);
}

#[test]
fn a_change_between_inspection_and_the_recovering_write_is_not_overwritten() {
    for recurrence in [None, Some("RRULE:FREQ=DAILY;COUNT=2")] {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        if let Some(rule) = recurrence {
            fixture.execute(&format!(
                "UPDATE sync_outbox SET mutation = json_set(mutation, '$.mutation.recurrence',
                 json('{{\"rules\":[\"{rule}\"],\"time_zone\":\"UTC\"}}'))"
            ));
        }
        lose_first_response(&fixture);
        fixture.update(&event.id, input(None, "Edited here", 9));
        let id = remote_id(&event);
        fixture.google.remote.lock().unwrap().after_read =
            Some((id.clone(), json!({"summary": "Edited elsewhere"})));

        retry(&fixture);
        retry(&fixture);

        assert_eq!(fixture.google.event(&id)["summary"], "Edited elsewhere");
        assert_eq!(fixture.count(CONFLICTS), 1);
    }
}

#[test]
fn engines_retrying_one_creation_at_once_send_it_once() {
    for _ in 0..5 {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        let engine = |database: Arc<Database>| {
            let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
            SyncEngine::with_api(database, api)
        };
        let engines = [
            engine(Arc::clone(&fixture.database)),
            engine(Arc::new(Database::new(fixture.database_path()))),
        ];
        let barrier = Barrier::new(engines.len());

        thread::scope(|scope| {
            for engine in &engines {
                scope.spawn(|| {
                    barrier.wait();
                    let _ = engine.sync_account_with_credential(&fixture.account, "token");
                });
            }
        });
        engine(Arc::new(Database::new(fixture.database_path())))
            .sync_account_with_credential(&fixture.account, "token")
            .unwrap();

        let posted = fixture.google.remote.lock().unwrap();
        assert_eq!(posted.requests.iter().filter(|it| *it == "POST").count(), 1);
        drop(posted);
        assert_eq!(fixture.google.only_event()["id"], remote_id(&event));
        fixture.assert_settled();
        assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
        assert_eq!(
            fixture.count("SELECT count(*) FROM external_event_links WHERE etag IS NOT NULL"),
            1
        );
    }
}

#[test]
fn following_changes_are_preserved_before_every_remote_write_boundary() {
    for boundary in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            edit(
                &fixture,
                &fixture.linked("weekly_20261214"),
                "following",
                "Planning",
                9,
            );
            fixture.google.remote.lock().unwrap().interrupt = Some((boundary, applied));
            let events = fixture.google.remote.lock().unwrap().events.clone();
            let writes = fixture.google.writes();

            fixture.sync();

            assert_eq!(fixture.google.remote.lock().unwrap().events, events);
            assert_eq!(fixture.google.writes(), writes);
            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
        }
    }
}

#[test]
fn a_concurrent_exception_change_before_truncation_stops_the_split() {
    let fixture = Fixture::new();
    series(&fixture);
    exceptions(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    let mut exception = fixture.google.event("weekly_20261221");
    exception["summary"] = json!("Changed by another client");
    fixture.google.seed(exception);
    let before = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();
    fixture.sync();

    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(
        fixture.google.event("weekly")["recurrence"],
        json!(["RRULE:FREQ=WEEKLY;COUNT=4"])
    );
}

#[test]
fn a_blocked_following_change_cannot_be_retried_as_keep_local() {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    fixture.sync();
    let (id, revision): (String, String) = fixture
        .database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?,
            )
        })
        .unwrap();

    assert!(
        fixture
            .engine
            .resolve_with_credential(&id, &revision, ConflictResolution::KeepLocal, "token")
            .is_err()
    );
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

fn remove_series(fixture: &Fixture) {
    let mut remote = fixture.google.remote.lock().unwrap();
    remote.events.retain(|id, _| !id.starts_with("weekly"));
}

#[test]
fn an_edit_of_a_series_deleted_elsewhere_does_not_recreate_it() {
    for scope in ["occurrence", "following", "series"] {
        let fixture = Fixture::new();
        series(&fixture);
        edit(
            &fixture,
            &fixture.linked("weekly_20261214"),
            scope,
            "Planning",
            9,
        );
        remove_series(&fixture);

        fixture.sync();
        assert_eq!(fixture.count(CONFLICTS), 1, "{scope}");
        if scope != "occurrence" {
            let (id, revision): (String, String) = fixture
                .database
                .with(|connection| {
                    Ok(connection.query_row(
                        "SELECT id, revision FROM sync_conflicts",
                        [],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )?)
                })
                .unwrap();
            let kept = fixture.engine.resolve_with_credential(
                &id,
                &revision,
                ConflictResolution::KeepLocal,
                "token",
            );
            assert!(kept.is_err(), "{scope}");
            resolve(&fixture, ConflictResolution::UseRemote);
            retry(&fixture);
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
        }
    }
}

#[test]
fn deleting_a_series_already_deleted_elsewhere_settles() {
    for scope in ["following", "series"] {
        let fixture = Fixture::new();
        series(&fixture);
        delete(&fixture, &fixture.linked("weekly_20261214"), scope);
        remove_series(&fixture);

        fixture.sync();

        if scope == "following" {
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
        } else {
            assert!(fixture.google.remote.lock().unwrap().events.is_empty());
            fixture.assert_settled();
        }
    }
}

#[test]
fn following_changes_remain_conflicted_after_restart() {
    for write in 0..4 {
        for applied in [false, true] {
            let fixture = Fixture::new();
            series(&fixture);
            exceptions(&fixture);
            edit(
                &fixture,
                &fixture.linked("weekly_20261214"),
                "following",
                "Planning",
                9,
            );
            fixture.google.remote.lock().unwrap().interrupt = Some((write, applied));
            fixture.sync();
            fixture.execute("UPDATE sync_outbox SET status = 'processing', retry_after = NULL;");

            let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
            let database = Arc::new(Database::owning_process(fixture.database_path()));
            SyncEngine::with_api(database, api)
                .sync_account_with_credential(&fixture.account, "token")
                .unwrap();

            assert_eq!(fixture.count(CONFLICTS), 1);
            assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
            let remote = fixture.google.remote.lock().unwrap();
            let masters = remote
                .events
                .values()
                .filter(|event| event.get("recurrence").is_some())
                .count();
            assert_eq!(masters, 1, "{write} {applied}");
        }
    }
}

struct Keychain;

impl CredentialStore for Keychain {
    fn get(&self, _: &str) -> Result<String, CredentialError> {
        Ok("refresh".to_owned())
    }
    fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
        Ok(())
    }
    fn remove(&self, _: &str) -> Result<(), CredentialError> {
        Ok(())
    }
}

#[derive(Default)]
struct Refresher {
    rejected: AtomicBool,
}

impl TokenRefresher for Refresher {
    fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
        if self.rejected.load(Ordering::SeqCst) {
            return Err(TokenFailure::ReconnectRequired);
        }
        Ok(TokenGrant {
            access_token: "access".to_owned(),
            expires_in: std::time::Duration::from_secs(3600),
            refresh_token: None,
        })
    }
}

fn partly_split() -> (Fixture, SyncEngine, Arc<Refresher>) {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    fixture.google.remote.lock().unwrap().interrupt = Some((1, false));
    fixture.sync();
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    let refresher = Arc::new(Refresher::default());
    let tokens = GoogleTokenManager::new(Arc::new(Keychain), refresher.clone());
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    let engine =
        SyncEngine::with_api_and_tokens(Arc::clone(&fixture.database), api, Arc::new(tokens));
    (fixture, engine, refresher)
}

#[test]
fn following_scope_stays_conflicted_after_authentication() {
    let (fixture, engine, _) = partly_split();
    let before = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();

    engine.sync_account(&fixture.account).unwrap();

    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn a_split_waits_for_the_same_identity_to_reconnect() {
    let (fixture, engine, refresher) = partly_split();
    refresher.rejected.store(true, Ordering::SeqCst);
    let _ = engine.sync_account(&fixture.account);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(
        fixture.count("SELECT count(*) FROM accounts WHERE status = 'revoked'"),
        1
    );

    let other = fixture
        .database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "other", "o@example.com", None)
        })
        .unwrap()
        .id;
    refresher.rejected.store(false, Ordering::SeqCst);
    let writes = fixture.google.writes();
    engine.sync_account(&other).unwrap();
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM sync_outbox o JOIN accounts a ON a.id = o.account_id
                       WHERE a.status = 'revoked'"
        ),
        1
    );

    fixture
        .database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)
        })
        .unwrap();
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    engine.sync_account(&fixture.account).unwrap();
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    assert_eq!(fixture.google.writes(), writes);
}
