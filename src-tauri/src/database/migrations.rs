use rusqlite::{Connection, Transaction, TransactionBehavior};

use super::{Error, Result, diagnostics, schema};

pub(super) const SCHEMA_RECOVERY: u32 = 13;

const TABLE_REBUILDS: [u32; 3] = [9, 15, 20];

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
    include_str!("../../migrations/0013_schema_recovery.sql"),
    include_str!("../../migrations/0014_untitled_events.sql"),
    include_str!("../../migrations/0015_allow_untitled_events.sql"),
    include_str!("../../migrations/0016_recurring_workflows.sql"),
    include_str!("../../migrations/0017_calendar_rename.sql"),
    include_str!("../../migrations/0018_outbox_base_payload.sql"),
    include_str!("../../migrations/0019_reminders.sql"),
    include_str!("../../migrations/0020_provider_foundation.sql"),
    include_str!("../../migrations/0021_groups_and_invitations.sql"),
    include_str!("../../migrations/0022_calendar_order.sql"),
    include_str!("../../migrations/0023_tasks.sql"),
];

pub fn migrate(connection: &mut Connection, migrations: &[&str]) -> Result<()> {
    migrate_with(connection, migrations, true)
}

pub(super) fn migrate_without_recovery(
    connection: &mut Connection,
    migrations: &[&str],
) -> Result<()> {
    migrate_with(connection, migrations, false)
}

fn migrate_with(connection: &mut Connection, migrations: &[&str], recover: bool) -> Result<()> {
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
        if TABLE_REBUILDS.contains(&number) || (recover && number == SCHEMA_RECOVERY) {
            without_foreign_keys(connection, number, |connection| {
                run_migration(connection, number, sql, recover, true)
            })?;
        } else {
            run_migration(connection, number, sql, recover, false)?;
        }
    }
}

fn without_foreign_keys(
    connection: &mut Connection,
    number: u32,
    operation: impl FnOnce(&mut Connection) -> Result<()>,
) -> Result<()> {
    let pragma = |connection: &Connection, name: &str| -> Result<bool> {
        connection
            .pragma_query_value(None, name, |row| row.get(0))
            .map_err(|error| migration_error("read pragma", Some(number), error))
    };
    let set = |connection: &Connection, name: &str, value: bool| {
        connection
            .pragma_update(None, name, value)
            .map_err(|error| migration_error("set pragma", Some(number), error))
    };
    let foreign_keys = pragma(connection, "foreign_keys")?;
    let legacy_alter_table = pragma(connection, "legacy_alter_table")?;
    let result = set(connection, "foreign_keys", false)
        .and_then(|()| set(connection, "legacy_alter_table", true))
        .and_then(|()| operation(connection));
    let restored_alter = set(connection, "legacy_alter_table", legacy_alter_table);
    let restored_keys = set(connection, "foreign_keys", foreign_keys);
    result.and(restored_alter).and(restored_keys)
}

fn run_migration(
    connection: &mut Connection,
    number: u32,
    sql: &str,
    recover: bool,
    check_foreign_keys: bool,
) -> Result<()> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| migration_error("begin transaction", Some(number), error))?;
    if number == 5 {
        ensure_default_column(&transaction, number)?;
    }
    transaction
        .execute_batch(sql)
        .map_err(|error| migration_error("execute SQL", Some(number), error))?;
    if recover && number == SCHEMA_RECOVERY {
        schema::recover(&transaction)?;
    }
    if check_foreign_keys {
        let violations: bool = transaction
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
