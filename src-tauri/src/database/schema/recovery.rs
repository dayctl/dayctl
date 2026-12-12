use rusqlite::Connection;

use super::{
    Schema, Table, describe, object_differences, recovery_reference, reference, tokens,
    validate_against,
};
use crate::database::{Error, Result, diagnostics, migrations};

const REBUILT_TABLE: &str = "accounts";
const REBUILT_COLUMN: &str = "provider_authority";
const ADDABLE_TABLE: &str = "calendar_sync_state";
const ADDABLE_COLUMNS: [&str; 2] = ["last_attempt_at", "failure_count"];

pub fn recover(connection: &Connection) -> Result<()> {
    let expected = recovery_reference()?;
    let actual = describe(connection)?;
    let unrecognized = object_differences(&actual, expected);
    if !unrecognized.is_empty() {
        return refuse(&unrecognized);
    }
    rebuild_accounts(connection, &actual, expected)?;
    add_missing_columns(connection, &actual, expected)?;
    restore_missing_objects(connection, expected)?;
    validate_against(connection, expected)
}

fn refuse(differences: &[String]) -> Result<()> {
    diagnostics::log_schema_differences(differences);
    Err(Error::IncompatibleSchema)
}

/// `accounts` definitions without `provider_authority` that a supported
/// database can hold: the released version 8 table, and the version 9 table
/// as it was before the authority column was added.
fn historical_accounts(expected: &Table) -> Result<[Vec<String>; 2]> {
    let released = reference(&migrations::MIGRATIONS[..8])?
        .tables
        .remove(REBUILT_TABLE)
        .ok_or(Error::Storage)?;
    let draft = expected
        .definition
        .raw
        .replace("provider_authority TEXT NOT NULL DEFAULT '',", "")
        .replace(
            "provider, provider_authority, provider_subject",
            "provider, provider_subject",
        );
    Ok([released.definition.tokens, tokens(&draft)])
}

fn rebuild_accounts(connection: &Connection, actual: &Schema, expected: &Schema) -> Result<()> {
    let (Some(present), Some(table)) = (
        actual.tables.get(REBUILT_TABLE),
        expected.tables.get(REBUILT_TABLE),
    ) else {
        return Ok(());
    };
    if present
        .columns
        .iter()
        .any(|column| column.name == REBUILT_COLUMN)
    {
        return Ok(());
    }
    if !historical_accounts(table)?.contains(&present.definition.tokens) {
        return refuse(&["definition of accounts is not a supported one".to_owned()]);
    }
    let other_provider: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM accounts WHERE provider IS NOT 'google')",
        [],
        |row| row.get(0),
    )?;
    if other_provider {
        return refuse(&["accounts holds a provider whose authority is unknown".to_owned()]);
    }
    let create = table.definition.raw.replacen(
        "CREATE TABLE accounts",
        "CREATE TABLE accounts_recovered",
        1,
    );
    let columns = table
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .filter(|name| *name != REBUILT_COLUMN)
        .collect::<Vec<_>>()
        .join(", ");
    connection.execute_batch(&create)?;
    let copied = connection.execute_batch(&format!(
        "INSERT INTO accounts_recovered ({columns}) SELECT {columns} FROM accounts;"
    ));
    if let Err(error) = copied {
        diagnostics::log_sqlite_failure("copy accounts", None, &error);
        return refuse(&["accounts holds rows that break its constraints".to_owned()]);
    }
    connection.execute_batch(
        "DROP TABLE accounts;
         ALTER TABLE accounts_recovered RENAME TO accounts;",
    )?;
    Ok(())
}

fn add_missing_columns(connection: &Connection, actual: &Schema, expected: &Schema) -> Result<()> {
    let (Some(present), Some(table)) = (
        actual.tables.get(ADDABLE_TABLE),
        expected.tables.get(ADDABLE_TABLE),
    ) else {
        return Ok(());
    };
    for column in &table.columns {
        let missing = !present.columns.iter().any(|item| item.name == column.name);
        if !missing || !ADDABLE_COLUMNS.contains(&column.name.as_str()) {
            continue;
        }
        let not_null = if column.not_null { " NOT NULL" } else { "" };
        let default = column
            .default
            .as_ref()
            .map_or(String::new(), |value| format!(" DEFAULT {value}"));
        connection.execute_batch(&format!(
            "ALTER TABLE {ADDABLE_TABLE} ADD COLUMN {} {}{not_null}{default};",
            column.name, column.kind
        ))?;
    }
    Ok(())
}

fn restore_missing_objects(connection: &Connection, expected: &Schema) -> Result<()> {
    let present = describe(connection)?;
    for (objects, existing) in [
        (&expected.indexes, &present.indexes),
        (&expected.triggers, &present.triggers),
    ] {
        for (name, definition) in objects {
            if !existing.contains_key(name) {
                connection.execute_batch(&definition.raw)?;
            }
        }
    }
    Ok(())
}
