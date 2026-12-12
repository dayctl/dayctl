use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use rusqlite::Connection;

use super::{Error, Result, diagnostics, migrations};

mod compare;
mod recovery;

use compare::{differences, object_differences};

pub(super) use compare::tokens;
pub use recovery::recover;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Column {
    pub name: String,
    pub kind: String,
    pub not_null: bool,
    pub default: Option<String>,
    pub primary_key: i64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Definition {
    pub raw: String,
    pub tokens: Vec<String>,
}

impl Definition {
    fn new(sql: String) -> Self {
        Self {
            tokens: tokens(&sql),
            raw: sql,
        }
    }
}

#[derive(Clone, Debug)]
pub(super) struct Table {
    pub definition: Definition,
    pub columns: Vec<Column>,
    pub foreign_keys: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub(super) struct Schema {
    pub tables: BTreeMap<String, Table>,
    pub indexes: BTreeMap<String, Definition>,
    pub triggers: BTreeMap<String, Definition>,
    pub views: BTreeSet<String>,
}

pub fn validate(connection: &Connection) -> Result<()> {
    validate_against(connection, latest()?)
}

pub(super) fn validate_against(connection: &Connection, expected: &Schema) -> Result<()> {
    let differences = differences(&describe(connection)?, expected);
    if differences.is_empty() {
        return Ok(());
    }
    diagnostics::log_schema_differences(&differences);
    Err(Error::IncompatibleSchema)
}

fn latest() -> Result<&'static Schema> {
    static LATEST: OnceLock<Schema> = OnceLock::new();
    if migrations::MIGRATIONS.len() == migrations::SCHEMA_RECOVERY as usize {
        return recovery_reference();
    }
    cached(&LATEST, migrations::MIGRATIONS)
}

pub(super) fn recovery_reference() -> Result<&'static Schema> {
    static RECOVERY: OnceLock<Schema> = OnceLock::new();
    cached(
        &RECOVERY,
        &migrations::MIGRATIONS[..migrations::SCHEMA_RECOVERY as usize],
    )
}

fn cached(cell: &'static OnceLock<Schema>, list: &[&str]) -> Result<&'static Schema> {
    if let Some(schema) = cell.get() {
        return Ok(schema);
    }
    let schema = reference(list)?;
    Ok(cell.get_or_init(|| schema))
}

pub(super) fn reference(list: &[&str]) -> Result<Schema> {
    let mut connection = Connection::open_in_memory()?;
    migrations::migrate_without_recovery(&mut connection, list)?;
    describe(&connection)
}

pub(super) fn describe(connection: &Connection) -> Result<Schema> {
    let mut schema = Schema::default();
    let mut statement = connection.prepare(
        "SELECT type, name, sql FROM sqlite_master
         WHERE sql IS NOT NULL AND substr(name, 1, 7) <> 'sqlite_'",
    )?;
    let objects = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (kind, name, sql) in objects {
        match kind.as_str() {
            "table" => {
                let table = Table {
                    columns: columns(connection, &name)?,
                    foreign_keys: foreign_keys(connection, &name)?,
                    definition: Definition::new(sql),
                };
                schema.tables.insert(name, table);
            }
            "index" => {
                schema.indexes.insert(name, Definition::new(sql));
            }
            "trigger" => {
                schema.triggers.insert(name, Definition::new(sql));
            }
            _ => {
                schema.views.insert(name);
            }
        }
    }
    Ok(schema)
}

fn columns(connection: &Connection, table: &str) -> Result<Vec<Column>> {
    let mut statement = connection.prepare(
        "SELECT name, type, \"notnull\", dflt_value, pk FROM pragma_table_info(?1) ORDER BY cid",
    )?;
    let columns = statement
        .query_map([table], |row| {
            Ok(Column {
                name: row.get(0)?,
                kind: row.get(1)?,
                not_null: row.get(2)?,
                default: row.get(3)?,
                primary_key: row.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(columns)
}

fn foreign_keys(connection: &Connection, table: &str) -> Result<Vec<String>> {
    let mut statement = connection.prepare(
        "SELECT seq, \"from\", \"table\", \"to\", on_update, on_delete
         FROM pragma_foreign_key_list(?1) ORDER BY id, seq",
    )?;
    let keys = statement
        .query_map([table], |row| {
            Ok(format!(
                "{}.{}->{}.{} update={} delete={}",
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?.unwrap_or_default(),
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(keys)
}
