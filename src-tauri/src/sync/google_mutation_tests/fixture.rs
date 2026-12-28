use super::super::engine::SyncEngine;
use super::input;
use super::remote::FakeGoogle;
use crate::database::Database;
use crate::events::model::{Event, EventInput};
use crate::events::repository;
use crate::providers::google::GoogleApi;
use std::path::PathBuf;
use std::sync::Arc;
use uuid::Uuid;

pub struct Fixture {
    pub(super) directory: PathBuf,
    pub database: Arc<Database>,
    pub engine: SyncEngine,
    pub google: FakeGoogle,
    pub account: String,
    pub calendar: String,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.directory);
    }
}

impl Fixture {
    pub fn new() -> Self {
        let google = FakeGoogle::start();
        let directory = std::env::temp_dir().join(format!("dayctl-mutation-{}", Uuid::new_v4()));
        let database = Arc::new(Database::new(directory.join("calendar.sqlite3")));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)
            })
            .unwrap()
            .id;
        let calendar = database
            .with(|connection| {
                crate::calendars::repository::sync_external(
                    connection,
                    &account,
                    vec![crate::calendars::model::ExternalCalendar {
                        rename_scope: None,
                        provider_calendar_id: "work".to_owned(),
                        name: "Work".to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    }],
                )?;
                Ok(connection.query_row(
                    "SELECT id FROM calendars WHERE source = 'google'",
                    [],
                    |row| row.get(0),
                )?)
            })
            .unwrap();
        let api = GoogleApi::with_base_url(&google.base(), false).unwrap();
        let engine = SyncEngine::with_api(Arc::clone(&database), api);
        Self {
            directory,
            database,
            engine,
            google,
            account,
            calendar,
        }
    }

    pub fn database_path(&self) -> PathBuf {
        self.directory.join("calendar.sqlite3")
    }

    pub fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    pub fn create(&self, title: &str) -> Event {
        self.database
            .with(|connection| {
                repository::create(connection, input(Some(&self.calendar), title, 9))
            })
            .unwrap()
    }

    pub fn update(&self, id: &str, content: EventInput) {
        self.database
            .with(|connection| repository::update(connection, id, content))
            .unwrap();
    }

    pub fn delete(&self, id: &str) {
        self.database
            .with(|connection| repository::delete(connection, id))
            .unwrap();
    }

    pub fn imported(&self, title: &str) -> Event {
        self.database
            .with(|connection| {
                Ok(repository::list(connection)?
                    .into_iter()
                    .find(|event| event.content.title == title)
                    .unwrap())
            })
            .unwrap()
    }

    pub fn linked(&self, provider_id: &str) -> Event {
        self.database
            .with(|connection| {
                let id: String = connection.query_row(
                    "SELECT event_id FROM external_event_links WHERE provider_event_id = ?1",
                    [provider_id],
                    |row| row.get(0),
                )?;
                Ok(repository::list(connection)?
                    .into_iter()
                    .find(|event| event.id == id)
                    .unwrap())
            })
            .unwrap()
    }

    pub fn execute(&self, sql: &str) {
        self.database
            .with(|connection| Ok(connection.execute(sql, [])?))
            .unwrap();
    }

    pub fn count(&self, sql: &str) -> i64 {
        self.database
            .with(|connection| Ok(connection.query_row(sql, [], |row| row.get(0))?))
            .unwrap()
    }

    pub fn assert_settled(&self) {
        assert_eq!(self.count("SELECT count(*) FROM sync_outbox"), 0, "outbox");
        assert_eq!(
            self.count("SELECT count(*) FROM sync_conflicts"),
            0,
            "conflicts"
        );
    }
}
