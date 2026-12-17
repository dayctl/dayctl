use std::path::PathBuf;

use rusqlite::Connection;
use uuid::Uuid;

use super::{Database, migrations};
use crate::calendars::{
    model::{AccessLevel, CalendarSource, ExternalCalendar},
    repository as calendars,
};
use crate::events::{model::EventInput, repository as events};

mod compare;
mod defaults;
pub(crate) mod drift;
mod migration;
mod verify;

pub(crate) struct TempDatabase(PathBuf);

impl TempDatabase {
    pub(crate) fn new() -> Self {
        Self(std::env::temp_dir().join(format!("yellowey-migration-{}", Uuid::new_v4())))
    }

    pub(crate) fn raw(&self) -> Connection {
        let connection = Connection::open(self.path()).unwrap();
        connection
            .pragma_update(None, "foreign_keys", true)
            .unwrap();
        connection
    }

    pub(super) fn open(&self) -> Database {
        Database::new(self.path())
    }

    pub(crate) fn path(&self) -> PathBuf {
        self.0.join("yellowey.sqlite3")
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(crate) fn schema(version: usize) -> TempDatabase {
    let database = TempDatabase::new();
    std::fs::create_dir_all(&database.0).unwrap();
    let mut connection = database.raw();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..version]).unwrap();
    database
}

pub(crate) fn seed_v4(connection: &mut Connection) -> (String, String, String, String) {
    let account_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, display_name, status, created_at, updated_at)
             VALUES (?1, 'google', 'migration-subject', 'migration@example.com', NULL, 'connected', 'created', 'updated')",
            [&account_id],
        )
        .unwrap();
    calendars::sync_external(
        connection,
        &account_id,
        vec![ExternalCalendar {
            provider_calendar_id: "work-calendar".to_owned(),
            name: "Work".to_owned(),
            access_level: AccessLevel::Writer,
            color: Some("#446688".to_owned()),
        }],
    )
    .unwrap();
    let calendar = calendars::list(connection)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.source == CalendarSource::Google)
        .unwrap();
    let event = events::create(
        connection,
        EventInput {
            title: "Preserved event".to_owned(),
            starts_at: "2026-12-07T09:00:00.000Z".to_owned(),
            ends_at: "2026-12-07T10:00:00.000Z".to_owned(),
            ..EventInput::default()
        },
    )
    .unwrap();
    let link_id = Uuid::new_v4().to_string();
    connection.execute(
        "INSERT INTO external_event_links (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
         VALUES (?1, ?2, ?3, ?4, 'provider-event', 'etag-1', '{}')",
        rusqlite::params![link_id, event.id, account_id, calendar.id],
    ).unwrap();
    connection
        .execute(
            "INSERT INTO calendar_sync_state (calendar_id, account_id, sync_token, last_success_at)
         VALUES (?1, ?2, 'opaque-cursor', '2026-12-07T00:00:00Z')",
            rusqlite::params![calendar.id, account_id],
        )
        .unwrap();
    connection.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'update', '{}', 'pending', 'created', 'updated')",
        rusqlite::params![Uuid::new_v4().to_string(), account_id, calendar.id, event.id],
    ).unwrap();
    connection.execute(
        "INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, local_value, remote_value, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, '{\"title\":\"local\"}', '{\"title\":\"remote\"}', 'created', 'updated')",
        rusqlite::params![Uuid::new_v4().to_string(), account_id, calendar.id, event.id],
    ).unwrap();
    (event.id, account_id, calendar.id, link_id)
}

pub(super) fn drop_default_column(connection: &Connection) {
    connection
        .execute("DROP INDEX one_default_calendar", [])
        .unwrap();
    connection
        .execute("ALTER TABLE calendars DROP COLUMN is_default", [])
        .unwrap();
}

pub(super) fn defaults(database: &Database) -> Vec<String> {
    database
        .with(|connection| {
            let mut statement = connection.prepare(
                "SELECT id FROM calendars WHERE is_default = 1 AND access_level IN ('owner', 'writer')",
            )?;
            statement
                .query_map([], |row| row.get(0))?
                .collect::<rusqlite::Result<Vec<String>>>()
                .map_err(Into::into)
        })
        .unwrap()
}
