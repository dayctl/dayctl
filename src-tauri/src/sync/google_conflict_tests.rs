use std::sync::Arc;

use serde_json::json;

use super::conflicts::{self, ConflictResolution};
use super::google_mutation_tests::{Fixture, input, remote_id};
use super::repository::{self, RemoteEvent, SyncTarget};
use crate::database::{Database, Error};
use crate::events::model::Event;

fn conflicted() -> (Fixture, Event) {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();
    let mut remote = fixture.google.only_event();
    remote["summary"] = json!("Theirs");
    fixture.google.seed(remote);
    fixture.update(&event.id, input(None, "Mine", 9));
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    (fixture, event)
}

fn revision(fixture: &Fixture) -> (String, String) {
    fixture
        .database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT id, revision FROM sync_conflicts", [], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?,
            )
        })
        .unwrap()
}

fn resolve(fixture: &Fixture, event: &Event, resolution: ConflictResolution) {
    let (id, revision) = revision(fixture);
    let current = fixture.google.event(&remote_id(event));
    let mut content = input(Some(&fixture.calendar), "Theirs", 9);
    content.calendar_id = None;
    let remote = RemoteEvent {
        provider_event_id: remote_id(event),
        etag: current["etag"].as_str().map(str::to_owned),
        payload: current.to_string(),
        recurrence: None,
        content: Some(content),
        deleted: false,
        created_at: None,
        updated_at: None,
    };
    fixture
        .database
        .with(|connection| {
            let record = conflicts::load_for_resolution(connection, &id, &revision)?;
            conflicts::apply(connection, &record, &revision, resolution, Some(&remote))
        })
        .unwrap();
}

fn summary(fixture: &Fixture, event: &Event) -> String {
    fixture.google.event(&remote_id(event))["summary"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn targets(database: &Database, account: &str) -> Vec<SyncTarget> {
    database
        .with(|connection| repository::targets(connection, account))
        .unwrap()
}

#[test]
fn a_newer_edit_waits_for_the_conflict_and_is_what_keeping_local_sends() {
    let (fixture, event) = conflicted();
    fixture.update(&event.id, input(None, "Newer", 10));
    let writes = fixture.google.writes();

    fixture.sync();
    fixture.sync();

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(summary(&fixture, &event), "Theirs");

    resolve(&fixture, &event, ConflictResolution::KeepLocal);
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    fixture.assert_settled();
}

#[test]
fn a_conflict_does_not_hold_back_other_events() {
    let (fixture, event) = conflicted();
    let other = fixture.create("Other");

    fixture.sync();

    assert_eq!(summary(&fixture, &other), "Other");
    assert_eq!(summary(&fixture, &event), "Theirs");
}

#[test]
fn a_local_edit_invalidates_a_resolution_chosen_before_it() {
    let (fixture, event) = conflicted();
    let (id, stale) = revision(&fixture);

    fixture.delete(&event.id);

    assert!(matches!(
        fixture
            .database
            .with(|connection| conflicts::load_for_resolution(connection, &id, &stale)),
        Err(Error::Conflict)
    ));
}

#[test]
fn a_queued_resolution_that_has_to_wait_sends_later_edits_too() {
    let (fixture, event) = conflicted();
    resolve(&fixture, &event, ConflictResolution::KeepLocal);
    fixture.google.refuse(Some(500));
    fixture.sync();
    fixture.update(&event.id, input(None, "Newer", 10));

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    fixture.assert_settled();
}

#[test]
fn a_failed_resolution_keeps_holding_the_event_until_its_retry_succeeds() {
    let (fixture, event) = conflicted();
    resolve(&fixture, &event, ConflictResolution::KeepBoth);
    fixture.google.refuse(Some(400));
    fixture.sync();
    fixture.google.refuse(None);
    fixture.update(&event.id, input(None, "Newer", 10));
    let writes = fixture.google.writes();

    fixture.sync();
    assert_eq!(fixture.google.writes(), writes);

    resolve(&fixture, &event, ConflictResolution::Retry);
    fixture.sync();
    fixture.sync();

    assert_eq!(summary(&fixture, &event), "Newer");
    assert_eq!(fixture.google.remote.lock().unwrap().events.len(), 2);
    fixture.assert_settled();
}

#[test]
fn a_change_is_claimed_once_and_never_after_its_event_conflicts() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    let target = targets(&fixture.database, &fixture.account).remove(0);
    let item = fixture
        .database
        .with(|connection| repository::pending_outbox(connection, &target))
        .unwrap()
        .remove(0);
    let claim = || {
        fixture
            .database
            .with(|connection| repository::claim_outbox(connection, &item))
            .unwrap()
    };
    assert!(claim().is_some());
    assert!(claim().is_none());

    fixture
        .database
        .with(|connection| repository::record_outbox_conflict(connection, &item, None))
        .unwrap();
    fixture.execute("UPDATE sync_outbox SET status = 'pending'");

    assert!(claim().is_none());
}

#[test]
fn an_interrupted_send_stays_held_after_a_restart() {
    let (fixture, event) = conflicted();
    fixture.update(&event.id, input(None, "Newer", 10));
    fixture.execute("UPDATE sync_outbox SET status = 'processing'");
    let reopened = Arc::new(Database::owning_process(fixture.database_path()));
    let target = targets(&reopened, &fixture.account).remove(0);

    let pending = reopened
        .with(|connection| repository::pending_outbox(connection, &target))
        .unwrap();

    assert!(pending.is_empty());
}

#[test]
fn keeping_an_untitled_local_version_sends_no_placeholder() {
    let fixture = Fixture::new();
    fixture.google.seed(json!({"id": "untitled"}));
    fixture.sync();
    let id: String = fixture
        .database
        .with(|connection| Ok(connection.query_row("SELECT id FROM events", [], |row| row.get(0))?))
        .unwrap();
    let mut remote = fixture.google.event("untitled");
    remote["location"] = json!("Theirs");
    remote["start"]["dateTime"] = json!("2026-12-14T15:00:00Z");
    remote["end"]["dateTime"] = json!("2026-12-14T16:00:00Z");
    fixture.google.seed(remote);
    fixture.update(&id, input(None, "", 12));
    fixture.sync();

    let (conflict, revision) = revision(&fixture);
    fixture
        .database
        .with(|connection| {
            let record = conflicts::load_for_resolution(connection, &conflict, &revision)?;
            let remote = RemoteEvent {
                provider_event_id: "untitled".to_owned(),
                etag: fixture.google.event("untitled")["etag"]
                    .as_str()
                    .map(str::to_owned),
                payload: fixture.google.event("untitled").to_string(),
                recurrence: None,
                content: None,
                deleted: false,
                created_at: None,
                updated_at: None,
            };
            conflicts::apply(
                connection,
                &record,
                &revision,
                ConflictResolution::KeepLocal,
                Some(&remote),
            )
        })
        .unwrap();
    fixture.sync();

    let remote = fixture.google.event("untitled");
    assert_eq!(remote["summary"].as_str().unwrap_or_default(), "");
    assert_eq!(remote["start"]["dateTime"], "2026-12-14T12:00:00.000Z");
    fixture.assert_settled();
}
