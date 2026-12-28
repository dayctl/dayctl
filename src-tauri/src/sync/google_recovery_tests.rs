mod following;
mod single;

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

fn remove_series(fixture: &Fixture) {
    let mut remote = fixture.google.remote.lock().unwrap();
    remote.events.retain(|id, _| !id.starts_with("weekly"));
}
