use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use rusqlite::Connection;

use super::{Error, Result, backup, diagnostics, migrations, schema};

pub struct Database {
    path: PathBuf,
    connection: Mutex<Option<Connection>>,
    reclaim_interrupted_outbox: bool,
}

impl Database {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            connection: Mutex::new(None),
            reclaim_interrupted_outbox: false,
        }
    }

    /// For the one database an application process owns. Operations left in
    /// `processing` by a previous process are returned to `pending` on first
    /// open; any other `Database` on the same file must not do this, because
    /// it would take back a claim held by a live engine.
    pub fn owning_process(path: PathBuf) -> Self {
        Self {
            reclaim_interrupted_outbox: true,
            ..Self::new(path)
        }
    }

    pub fn with<T>(&self, operation: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        let mut slot = self
            .connection
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let connection = match &mut *slot {
            Some(connection) => connection,
            empty => empty.insert(self.open()?),
        };

        operation(connection)
    }

    fn open(&self) -> Result<Connection> {
        if let Some(directory) = self.path.parent() {
            std::fs::create_dir_all(directory).map_err(|error| {
                diagnostics::log_io_failure("create database directory", &error);
                Error::Storage
            })?;
        }

        let mut connection = sqlite("open database", Connection::open(&self.path))?;
        sqlite(
            "configure busy timeout",
            connection.busy_timeout(Duration::from_secs(5)),
        )?;
        sqlite(
            "enable foreign keys",
            connection.pragma_update(None, "foreign_keys", true),
        )?;
        backup::before_upgrade(&connection, &self.path, migrations::MIGRATIONS.len())?;
        migrations::migrate(&mut connection, migrations::MIGRATIONS)?;
        schema::validate(&connection)?;
        if self.reclaim_interrupted_outbox {
            sqlite(
                "recover interrupted outbox operations",
                connection.execute(
                    "UPDATE sync_outbox SET status = 'pending' WHERE status = 'processing'",
                    [],
                ),
            )?;
        }
        sqlite(
            "configure write-ahead logging",
            connection.pragma_update(None, "journal_mode", "WAL"),
        )?;
        sqlite(
            "configure synchronous writes",
            connection.pragma_update(None, "synchronous", "FULL"),
        )?;

        Ok(connection)
    }
}

fn sqlite<T>(stage: &'static str, result: rusqlite::Result<T>) -> Result<T> {
    result.map_err(|error| {
        diagnostics::log_sqlite_failure(stage, None, &error);
        Error::from(error)
    })
}
