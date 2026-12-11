use rusqlite::{Connection, Transaction, TransactionBehavior};

use super::{Error, Result, diagnostics};

pub const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/0001_create_events.sql"),
    include_str!("../../migrations/0002_calendars_and_sync.sql"),
    include_str!("../../migrations/0003_sync_generation.sql"),
    include_str!("../../migrations/0004_outbox_processing.sql"),
    include_str!("../../migrations/0005_default_calendar_repair.sql"),
    include_str!("../../migrations/0006_sync_attempts.sql"),
    include_str!("../../migrations/0007_conflict_resolution.sql"),
    include_str!("../../migrations/0008_conflict_revision.sql"),
    include_str!("../../migrations/0009_provider_accounts.sql"),
    include_str!("../../migrations/0010_recurrence.sql"),
    include_str!("../../migrations/0011_recurrence_schedules.sql"),
    include_str!("../../migrations/0012_series_revision.sql"),
];

pub fn migrate(connection: &mut Connection, migrations: &[&str]) -> Result<()> {
    loop {
        let version: u32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(|error| migration_error("read schema version", None, error))?;

        let index = version as usize;
        if index > migrations.len() {
            return Err(Error::UnsupportedSchema);
        }

        let Some(sql) = migrations.get(index) else {
            return Ok(());
        };

        let number = version + 1;
        let rebuild_foreign_key_parents = number == 9;
        if rebuild_foreign_key_parents {
            connection
                .pragma_update(None, "foreign_keys", false)
                .map_err(|error| {
                    migration_error("disable foreign keys for rebuild", Some(number), error)
                })?;
            connection
                .pragma_update(None, "legacy_alter_table", true)
                .map_err(|error| {
                    migration_error("preserve foreign key names", Some(number), error)
                })?;
        }

        let result = run_migration(connection, number, sql);
        if rebuild_foreign_key_parents {
            let restore = connection
                .pragma_update(None, "legacy_alter_table", false)
                .and_then(|()| connection.pragma_update(None, "foreign_keys", true));
            if let Err(error) = restore {
                return Err(migration_error(
                    "restore foreign key enforcement",
                    Some(number),
                    error,
                ));
            }
            if result.is_ok() {
                let violations: bool = connection
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)",
                        [],
                        |row| row.get(0),
                    )
                    .map_err(|error| migration_error("verify foreign keys", Some(number), error))?;
                if violations {
                    return Err(Error::Storage);
                }
            }
        }
        result?;
    }
}

fn run_migration(connection: &mut Connection, number: u32, sql: &str) -> Result<()> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| migration_error("begin transaction", Some(number), error))?;
    if number == 5 {
        ensure_default_column(&transaction, number)?;
    }
    transaction
        .execute_batch(sql)
        .map_err(|error| migration_error("execute SQL", Some(number), error))?;
    transaction
        .pragma_update(None, "user_version", number)
        .map_err(|error| migration_error("record schema version", Some(number), error))?;
    transaction
        .commit()
        .map_err(|error| migration_error("commit", Some(number), error))
}

fn ensure_default_column(transaction: &Transaction<'_>, number: u32) -> Result<()> {
    let exists: bool = transaction
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('calendars') WHERE name = 'is_default')",
            [],
            |row| row.get(0),
        )
        .map_err(|error| migration_error("inspect calendars columns", Some(number), error))?;
    if !exists {
        transaction
            .execute_batch(
                "ALTER TABLE calendars ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1));",
            )
            .map_err(|error| migration_error("add calendars.is_default", Some(number), error))?;
    }
    Ok(())
}

fn migration_error(stage: &'static str, number: Option<u32>, error: rusqlite::Error) -> Error {
    diagnostics::log_sqlite_failure(stage, number, &error);
    Error::from(error)
}
