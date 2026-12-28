use super::super::model::{Calendar, CalendarUpdate, NewLocalCalendar};
use super::renames::rename_remote;
use super::{format_timestamp, read};
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

pub fn create_local(connection: &mut Connection, input: NewLocalCalendar) -> Result<Calendar> {
    let name = validate_name(&input.name)?;
    let color = validate_color(&input.color)?;
    let id = Uuid::new_v4().to_string();
    let now = format_timestamp(OffsetDateTime::now_utc());
    let transaction = connection.transaction()?;
    transaction.execute(
        "INSERT INTO calendars (id, source, name, color, access_level, created_at, updated_at)
         VALUES (?1, 'local', ?2, ?3, 'owner', ?4, ?4)",
        params![id, name, color, now],
    )?;
    ensure_default_calendar(&transaction)?;
    let calendar = transaction.query_row(concat!(select!(), " WHERE c.id = ?1"), [&id], read)?;
    transaction.commit()?;
    Ok(calendar)
}

pub fn delete_local(connection: &mut Connection, id: &str) -> Result<()> {
    if id.is_empty() || id.len() > 64 {
        return Err(Error::Invalid("Invalid calendar identifier."));
    }
    let transaction = connection.transaction()?;
    let local_count: u32 = transaction.query_row(
        "SELECT count(*) FROM calendars WHERE source = 'local' AND access_level IN ('owner', 'writer')",
        [],
        |row| row.get(0),
    )?;
    if local_count <= 1 {
        return Err(Error::Invalid("Keep at least one local calendar."));
    }
    let exists: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1 AND source = 'local')",
        [id],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(Error::NotFound);
    }
    transaction.execute("DELETE FROM events WHERE calendar_id = ?1", [id])?;
    let removed = transaction.execute(
        "DELETE FROM calendars WHERE id = ?1 AND source = 'local'",
        [id],
    )?;
    if removed == 0 {
        return Err(Error::NotFound);
    }
    ensure_default_calendar(&transaction)?;
    transaction.commit()?;
    Ok(())
}

pub fn update_local(connection: &mut Connection, update: CalendarUpdate) -> Result<Calendar> {
    let name = update.name.as_deref().map(validate_name).transpose()?;
    let color = update.color.as_deref().map(validate_color).transpose()?;
    let now = format_timestamp(OffsetDateTime::now_utc());
    let transaction = connection.transaction()?;
    let writable: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1 AND source = 'local' AND access_level IN ('owner', 'writer'))",
        [&update.id], |row| row.get(0),
    )?;
    if !writable {
        return Err(Error::NotFound);
    }
    if update.is_default == Some(true) {
        transaction.execute("UPDATE calendars SET is_default = 0", [])?;
    }
    transaction.execute(
        "UPDATE calendars SET name = COALESCE(?2, name), color = COALESCE(?3, color),
         visible = COALESCE(?4, visible), is_default = COALESCE(?5, is_default), updated_at = ?6
         WHERE id = ?1 AND source = 'local'",
        params![
            update.id,
            name,
            color,
            update.visible,
            update.is_default,
            now
        ],
    )?;
    ensure_default_calendar(&transaction)?;
    let calendar =
        transaction.query_row(concat!(select!(), " WHERE c.id = ?1"), [&update.id], read)?;
    transaction.commit()?;
    Ok(calendar)
}

pub fn update_presentation(
    connection: &mut Connection,
    update: CalendarUpdate,
) -> Result<Calendar> {
    let color = update.color.as_deref().map(validate_color).transpose()?;
    let transaction = connection.transaction()?;
    if let Some(name) = &update.name {
        rename_remote(&transaction, &update.id, name)?;
    }
    let current: Option<String> = transaction
        .query_row(
            "SELECT access_level FROM calendars WHERE id = ?1",
            [&update.id],
            |row| row.get(0),
        )
        .optional()?;
    let Some(access_level) = current else {
        return Err(Error::NotFound);
    };
    if update.is_default == Some(true) {
        if !matches!(access_level.as_str(), "owner" | "writer") {
            return Err(Error::Invalid(
                "A read-only calendar cannot be the default.",
            ));
        }
        transaction.execute("UPDATE calendars SET is_default = 0", [])?;
    }
    transaction.execute(
        "UPDATE calendars SET color = COALESCE(?2, color), visible = COALESCE(?3, visible),
         is_default = COALESCE(?4, is_default), updated_at = ?5 WHERE id = ?1",
        params![
            update.id,
            color,
            update.visible,
            update.is_default,
            format_timestamp(OffsetDateTime::now_utc())
        ],
    )?;
    ensure_default_calendar(&transaction)?;
    let calendar =
        transaction.query_row(concat!(select!(), " WHERE c.id = ?1"), [&update.id], read)?;
    transaction.commit()?;
    Ok(calendar)
}

pub fn ensure_default_calendar(connection: &Connection) -> Result<()> {
    let selected = connection
        .query_row(
            "SELECT id FROM calendars WHERE access_level IN ('owner', 'writer')
             ORDER BY is_default DESC,
             CASE WHEN is_default = 1 AND source != 'local' THEN 0
                  WHEN is_default = 1 THEN 1
                  WHEN id = 'local-personal' THEN 0
                  WHEN source = 'local' THEN 1 ELSE 2 END,
             id LIMIT 1",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .ok_or(Error::Invalid("No writable calendar is available."))?;
    connection.execute(
        "UPDATE calendars SET is_default = 0 WHERE is_default = 1 AND id != ?1",
        [&selected],
    )?;
    connection.execute(
        "UPDATE calendars SET is_default = 1 WHERE id = ?1 AND is_default = 0",
        [selected],
    )?;
    Ok(())
}

pub fn validate_name(value: &str) -> Result<String> {
    let name = value.trim();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(Error::Invalid(
            "Calendar name must contain 1 to 200 characters.",
        ));
    }
    Ok(name.to_owned())
}

pub(super) fn validate_color(value: &str) -> Result<String> {
    valid_color(value).ok_or(Error::Invalid(
        "Calendar color must be a six-digit hex color.",
    ))
}

pub(super) fn valid_color(value: &str) -> Option<String> {
    (value.len() == 7
        && value.starts_with('#')
        && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit()))
    .then(|| value.to_ascii_lowercase())
}
