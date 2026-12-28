use super::super::model::{AccessLevel, CalendarSource, RenameScope};
use super::presentation::validate_name;
use super::{format_timestamp, read};
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;

pub(super) fn rename_remote(
    transaction: &rusqlite::Transaction,
    id: &str,
    name: &str,
) -> Result<()> {
    let name = validate_name(name)?;
    let calendar = transaction
        .query_row(concat!(select!(), " WHERE c.id = ?1"), [id], read)
        .optional()?
        .ok_or(Error::NotFound)?;
    let allowed = match calendar.rename_scope {
        Some(RenameScope::Shared) => {
            matches!(
                calendar.access_level,
                AccessLevel::Owner | AccessLevel::Writer
            )
        }
        Some(RenameScope::Personal) => true,
        None => false,
    };
    if calendar.source == CalendarSource::Local || !allowed || calendar.access_lost {
        return Err(Error::Invalid("This calendar cannot be renamed."));
    }
    if name != calendar.name {
        transaction.execute(
            "UPDATE calendars SET name = ?2, pending_name = ?2, rename_failed = 0, updated_at = ?3 WHERE id = ?1",
            params![id, name, format_timestamp(OffsetDateTime::now_utc())],
        )?;
    }
    Ok(())
}

pub struct PendingRename {
    pub id: String,
    pub provider_calendar_id: String,
    pub scope: RenameScope,
    pub name: String,
}

pub fn pending_renames(connection: &Connection, account_id: &str) -> Result<Vec<PendingRename>> {
    let mut statement = connection.prepare(
        "SELECT id, provider_calendar_id, rename_scope, pending_name FROM calendars
         WHERE account_id = ?1 AND pending_name IS NOT NULL AND rename_scope IS NOT NULL",
    )?;
    let rows = statement.query_map([account_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
        ))
    })?;
    Ok(rows
        .filter_map(|row| row.ok())
        .filter_map(|(id, provider_calendar_id, scope, name)| {
            RenameScope::from_db(&scope).map(|scope| PendingRename {
                id,
                provider_calendar_id,
                scope,
                name,
            })
        })
        .collect())
}

pub fn confirm_rename(connection: &Connection, id: &str, name: &str) -> Result<()> {
    connection.execute(
        "UPDATE calendars SET remote_name = ?2, pending_name = NULL, rename_failed = 0 WHERE id = ?1 AND pending_name = ?2",
        params![id, name],
    )?;
    Ok(())
}

pub fn reject_rename(connection: &Connection, id: &str, name: &str) -> Result<()> {
    connection.execute(
        "UPDATE calendars SET name = COALESCE(remote_name, name), pending_name = NULL, rename_failed = 1 WHERE id = ?1 AND pending_name = ?2",
        params![id, name],
    )?;
    Ok(())
}
