mod claims;
mod edits;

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
