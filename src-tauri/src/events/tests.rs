mod calendars;
mod schema;
mod storage;

use std::path::PathBuf;
use std::time::Instant;

use serde_json::Value;
use uuid::Uuid;

use super::model::EventInput;
use super::repository::{create, delete, list, update};
use super::validation::{validate_event, validate_id};
use crate::database::{Database, Error, migrations};

struct TempDatabase(PathBuf);

impl TempDatabase {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("dayctl-test-{}", Uuid::new_v4())))
    }

    fn path(&self) -> PathBuf {
        self.0.join("nested").join("events.sqlite3")
    }

    fn open(&self) -> Database {
        Database::new(self.path())
    }

    fn raw(&self) -> rusqlite::Connection {
        rusqlite::Connection::open(self.path()).unwrap()
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn timed(title: &str) -> EventInput {
    EventInput {
        title: title.to_owned(),
        starts_at: "2026-12-17T23:00:00.000Z".to_owned(),
        ends_at: "2026-12-19T01:00:00.000Z".to_owned(),
        ..EventInput::default()
    }
}

fn all_day() -> EventInput {
    EventInput {
        title: "Trip".to_owned(),
        all_day: true,
        starts_at: "2026-12-17".to_owned(),
        ends_at: "2026-12-20".to_owned(),
        location: Some("Brno".to_owned()),
        ..EventInput::default()
    }
}
