use rusqlite::{Connection, OptionalExtension, params, types::Type};
use time::OffsetDateTime;
use uuid::Uuid;

use super::model::{
    AccessLevel, Calendar, CalendarSource, CalendarUpdate, ExternalCalendar, NewLocalCalendar,
};
use crate::database::{Error, Result};

pub fn list(connection: &mut Connection) -> Result<Vec<Calendar>> {
    let mut statement = connection.prepare(
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email
         FROM calendars c LEFT JOIN accounts a ON a.id = c.account_id ORDER BY c.source, a.email, c.name COLLATE NOCASE",
    )?;
    statement
        .query_map([], read)?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn create_local(connection: &mut Connection, input: NewLocalCalendar) -> Result<Calendar> {
    let name = validate_name(&input.name)?;
    let color = validate_color(&input.color)?;
    let id = Uuid::new_v4().to_string();
    let now = format_timestamp(OffsetDateTime::now_utc());
    let transaction = connection.transaction()?;
    let calendar = transaction.query_row(
        "INSERT INTO calendars (id, source, name, color, access_level, created_at, updated_at)
         VALUES (?1, 'local', ?2, ?3, 'owner', ?4, ?4) RETURNING id, name, color, source, access_level, visible, is_default, account_id, NULL",
        params![id, name, color, now], read,
    )?;
    ensure_default_calendar(&transaction)?;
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
    let calendar = transaction.query_row(
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email
         FROM calendars c LEFT JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1",
        [&update.id],
        read,
    )?;
    transaction.commit()?;
    Ok(calendar)
}

pub fn discovered(calendar: crate::providers::ProviderCalendar) -> ExternalCalendar {
    ExternalCalendar {
        provider_calendar_id: calendar.provider_calendar_id,
        name: calendar.name,
        access_level: calendar.access_level,
        color: calendar.color,
    }
}

pub fn sync_external(
    connection: &mut Connection,
    account_id: &str,
    calendars: Vec<ExternalCalendar>,
) -> Result<()> {
    let provider: String = connection
        .query_row(
            "SELECT provider FROM accounts WHERE id = ?1",
            [account_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)?;
    for calendar in &calendars {
        if calendar.provider_calendar_id.is_empty() || calendar.provider_calendar_id.len() > 1024 {
            return Err(Error::Invalid("Calendar identifier is invalid."));
        }
        validate_name(&calendar.name)?;
    }
    let transaction = connection.transaction()?;
    let now = format_timestamp(OffsetDateTime::now_utc());
    if provider == "caldav" && !calendars.is_empty() {
        transaction.execute(
            "UPDATE calendars SET access_level = 'reader', sync_enabled = 0 WHERE account_id = ?1",
            [account_id],
        )?;
    }
    for calendar in calendars {
        let color = calendar
            .color
            .as_deref()
            .and_then(valid_color)
            .unwrap_or_else(|| "#64748b".to_owned());
        transaction.execute(
            "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?8, ?4, ?5, ?6, ?7, ?7)
             ON CONFLICT(account_id, provider_calendar_id) DO UPDATE SET
               name = excluded.name, access_level = excluded.access_level, sync_enabled = 1,
               updated_at = excluded.updated_at",
            params![Uuid::new_v4().to_string(), account_id, calendar.provider_calendar_id,
                validate_name(&calendar.name)?, color, calendar.access_level.as_db(), now, provider],
        )?;
    }
    ensure_default_calendar(&transaction)?;
    transaction.commit()?;
    Ok(())
}

pub fn update_presentation(
    connection: &mut Connection,
    update: CalendarUpdate,
) -> Result<Calendar> {
    if update.name.is_some() {
        return Err(Error::Invalid(
            "This calendar does not support that change.",
        ));
    }
    let color = update.color.as_deref().map(validate_color).transpose()?;
    let transaction = connection.transaction()?;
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
    let calendar = transaction.query_row(
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email
         FROM calendars c LEFT JOIN accounts a ON a.id = c.account_id WHERE c.id = ?1",
        [&update.id],
        read,
    )?;
    transaction.commit()?;
    Ok(calendar)
}

pub(crate) fn ensure_default_calendar(connection: &Connection) -> Result<()> {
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

fn validate_name(value: &str) -> Result<String> {
    let name = value.trim();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(Error::Invalid(
            "Calendar name must contain 1 to 200 characters.",
        ));
    }
    Ok(name.to_owned())
}

fn validate_color(value: &str) -> Result<String> {
    valid_color(value).ok_or(Error::Invalid(
        "Calendar color must be a six-digit hex color.",
    ))
}

fn valid_color(value: &str) -> Option<String> {
    (value.len() == 7
        && value.starts_with('#')
        && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit()))
    .then(|| value.to_ascii_lowercase())
}

fn format_timestamp(value: OffsetDateTime) -> String {
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        value.year(),
        u8::from(value.month()),
        value.day(),
        value.hour(),
        value.minute(),
        value.second(),
        value.millisecond()
    )
}

fn read(row: &rusqlite::Row) -> rusqlite::Result<Calendar> {
    let source: String = row.get(3)?;
    let source = match source.as_str() {
        "local" => CalendarSource::Local,
        "google" => CalendarSource::Google,
        "caldav" => CalendarSource::Caldav,
        _ => {
            return Err(rusqlite::Error::FromSqlConversionFailure(
                3,
                Type::Text,
                "invalid calendar source".into(),
            ));
        }
    };
    let level: String = row.get(4)?;
    let access_level = AccessLevel::from_provider(&level).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            4,
            Type::Text,
            "invalid calendar access level".into(),
        )
    })?;
    Ok(Calendar {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
        source,
        access_level,
        visible: row.get(5)?,
        is_default: row.get(6)?,
        account_id: row.get(7)?,
        account_email: row.get(8)?,
    })
}
