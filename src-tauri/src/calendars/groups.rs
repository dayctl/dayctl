pub mod commands;

use std::collections::BTreeSet;

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::repository::validate_name;
use crate::database::{Error, Result};

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarGroup {
    pub id: String,
    pub name: String,
    pub collapsed: bool,
    pub visible: bool,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CalendarGroupUpdate {
    pub id: String,
    pub name: Option<String>,
    pub collapsed: Option<bool>,
    pub visible: Option<bool>,
}

pub fn list(connection: &mut Connection) -> Result<Vec<CalendarGroup>> {
    let mut statement = connection.prepare(
        "SELECT id, name, collapsed, visible FROM calendar_groups ORDER BY position, id",
    )?;
    statement
        .query_map([], |row| {
            Ok(CalendarGroup {
                id: row.get(0)?,
                name: row.get(1)?,
                collapsed: row.get(2)?,
                visible: row.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

fn ensure_unused(connection: &Connection, name: &str, except: &str) -> Result<()> {
    let used: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendar_groups WHERE name = ?1 COLLATE NOCASE AND id != ?2)",
        [name, except],
        |row| row.get(0),
    )?;
    if used {
        return Err(Error::Invalid("A group with this name already exists."));
    }
    Ok(())
}

pub fn create(connection: &mut Connection, name: &str) -> Result<CalendarGroup> {
    let group = CalendarGroup {
        id: Uuid::new_v4().to_string(),
        name: validate_name(name)?,
        collapsed: false,
        visible: true,
    };
    ensure_unused(connection, &group.name, &group.id)?;
    connection.execute(
        "INSERT INTO calendar_groups (id, name, position)
         VALUES (?1, ?2, (SELECT COALESCE(max(position) + 1, 0) FROM calendar_groups))",
        params![group.id, group.name],
    )?;
    Ok(group)
}

pub fn update(connection: &mut Connection, update: CalendarGroupUpdate) -> Result<()> {
    let name = update.name.as_deref().map(validate_name).transpose()?;
    if let Some(name) = &name {
        ensure_unused(connection, name, &update.id)?;
    }
    let updated = connection.execute(
        "UPDATE calendar_groups SET name = COALESCE(?2, name),
         collapsed = COALESCE(?3, collapsed), visible = COALESCE(?4, visible) WHERE id = ?1",
        params![update.id, name, update.collapsed, update.visible],
    )?;
    (updated == 1).then_some(()).ok_or(Error::NotFound)
}

pub fn reorder(connection: &mut Connection, ids: &[String]) -> Result<()> {
    let known = list(connection)?;
    let requested: BTreeSet<_> = ids.iter().collect();
    if ids.len() != known.len() || known.iter().any(|group| !requested.contains(&group.id)) {
        return Err(Error::Invalid("The groups changed. Try again."));
    }
    let transaction = connection.transaction()?;
    for (position, id) in ids.iter().enumerate() {
        transaction.execute(
            "UPDATE calendar_groups SET position = ?2 WHERE id = ?1",
            params![id, position as i64],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

pub fn delete(connection: &mut Connection, id: &str) -> Result<()> {
    let removed = connection.execute("DELETE FROM calendar_groups WHERE id = ?1", [id])?;
    (removed == 1).then_some(()).ok_or(Error::NotFound)
}

pub fn assign(connection: &Connection, calendar: &str, group: Option<&str>) -> Result<()> {
    let known: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1)
         AND (?2 IS NULL OR EXISTS(SELECT 1 FROM calendar_groups WHERE id = ?2))",
        params![calendar, group],
        |row| row.get(0),
    )?;
    if !known {
        return Err(Error::NotFound);
    }
    match group {
        Some(group) => connection.execute(
            "INSERT INTO calendar_group_members (calendar_id, group_id) VALUES (?1, ?2)
             ON CONFLICT(calendar_id) DO UPDATE SET group_id = excluded.group_id",
            [calendar, group],
        )?,
        None => connection.execute(
            "DELETE FROM calendar_group_members WHERE calendar_id = ?1",
            [calendar],
        )?,
    };
    Ok(())
}

pub fn place(
    connection: &mut Connection,
    calendar: &str,
    group: Option<&str>,
    order: &[String],
) -> Result<()> {
    let unique: BTreeSet<_> = order.iter().map(String::as_str).collect();
    if unique.len() != order.len() || !unique.contains(calendar) {
        return Err(Error::Invalid("The calendars changed. Try again."));
    }
    let transaction = connection.transaction()?;
    assign(&transaction, calendar, group)?;
    for (position, id) in order.iter().enumerate() {
        let updated = transaction.execute(
            "UPDATE calendars SET position = ?2 WHERE id = ?1",
            params![id, position as i64],
        )?;
        if updated != 1 {
            return Err(Error::Invalid("The calendars changed. Try again."));
        }
    }
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests;
