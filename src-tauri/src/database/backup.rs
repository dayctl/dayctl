use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::Connection;
use rusqlite::backup::Backup;

use super::{Error, Result, diagnostics};

const DIRECTORY: &str = "backups";

pub(super) fn path(database: &Path, version: u32) -> PathBuf {
    database
        .with_file_name(DIRECTORY)
        .join(format!("dayctl-schema-{version}.sqlite3"))
}

pub(super) fn before_upgrade(
    connection: &Connection,
    database: &Path,
    latest: usize,
) -> Result<()> {
    let version: u32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version == 0 || version as usize >= latest {
        return Ok(());
    }

    let target = path(database, version);
    let partial = target.with_extension("partial");
    let result = write(connection, database, &partial).and_then(|()| {
        std::fs::rename(&partial, &target).map_err(|error| {
            diagnostics::log_io_failure("keep database backup", &error);
            Error::Backup
        })
    });
    if result.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    result
}

fn write(connection: &Connection, database: &Path, partial: &Path) -> Result<()> {
    if let Some(directory) = partial.parent() {
        std::fs::create_dir_all(directory).map_err(|error| {
            diagnostics::log_io_failure("create backup directory", &error);
            Error::Backup
        })?;
    }
    std::fs::File::create(partial)
        .and_then(|file| file.set_permissions(std::fs::metadata(database)?.permissions()))
        .map_err(|error| {
            diagnostics::log_io_failure("create database backup", &error);
            Error::Backup
        })?;
    copy(connection, partial).map_err(|error| {
        diagnostics::log_sqlite_failure("back up database", None, &error);
        Error::Backup
    })
}

fn copy(connection: &Connection, partial: &Path) -> rusqlite::Result<()> {
    let mut target = Connection::open(partial)?;
    Backup::new(connection, &mut target)?.run_to_completion(1024, Duration::ZERO, None)?;
    target.pragma_update(None, "journal_mode", "DELETE")?;
    target.close().map_err(|(_, error)| error)
}
