use rusqlite::{Connection, OptionalExtension, params, types::Type};
use time::OffsetDateTime;
use uuid::Uuid;

use super::model::{
    AccessLevel, Calendar, CalendarSource, CalendarUpdate, ExternalCalendar, NewLocalCalendar,
    RenameScope,
};
use crate::database::{Error, Result};

pub fn list(connection: &mut Connection) -> Result<Vec<Calendar>> {
    let mut statement = connection.prepare(
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email, c.rename_scope, c.pending_name IS NOT NULL, c.rename_failed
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
         VALUES (?1, 'local', ?2, ?3, 'owner', ?4, ?4) RETURNING id, name, color, source, access_level, visible, is_default, account_id, NULL, NULL, 0, 0",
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
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email, c.rename_scope, c.pending_name IS NOT NULL, c.rename_failed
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
        rename_scope: calendar.rename_scope,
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
        let name = validate_name(&calendar.name)?;
        let scope = calendar.rename_scope.map(RenameScope::as_db);
        let inserted = transaction.execute(
            "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, remote_name, color, access_level, rename_scope, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7, ?8, ?9, ?9)
             ON CONFLICT(account_id, provider_calendar_id) DO NOTHING",
            params![Uuid::new_v4().to_string(), account_id, calendar.provider_calendar_id,
                provider, name, color, calendar.access_level.as_db(), scope, now],
        )?;
        if inserted == 0 {
            reconcile_name(&transaction, account_id, &calendar, &name, scope, &now)?;
        }
    }
    ensure_default_calendar(&transaction)?;
    transaction.commit()?;
    Ok(())
}

fn reconcile_name(
    transaction: &rusqlite::Transaction,
    account_id: &str,
    calendar: &ExternalCalendar,
    remote: &str,
    scope: Option<&str>,
    now: &str,
) -> Result<()> {
    let (pending, known): (Option<String>, Option<String>) = transaction.query_row(
        "SELECT pending_name, remote_name FROM calendars WHERE account_id = ?1 AND provider_calendar_id = ?2",
        params![account_id, calendar.provider_calendar_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let keep_pending = pending
        .as_deref()
        .is_some_and(|pending| pending != remote && known.as_deref() == Some(remote));
    transaction.execute(
        "UPDATE calendars SET remote_name = ?3, access_level = ?4, rename_scope = ?5, sync_enabled = 1,
           name = CASE WHEN ?6 THEN name ELSE ?3 END,
           pending_name = CASE WHEN ?6 THEN pending_name ELSE NULL END,
           rename_failed = CASE WHEN ?6 OR remote_name IS ?3 THEN rename_failed ELSE 0 END,
           updated_at = ?7
         WHERE account_id = ?1 AND provider_calendar_id = ?2",
        params![account_id, calendar.provider_calendar_id, remote,
            calendar.access_level.as_db(), scope, keep_pending, now],
    )?;
    Ok(())
}

fn rename_remote(transaction: &rusqlite::Transaction, id: &str, name: &str) -> Result<()> {
    let name = validate_name(name)?;
    let current: Option<(String, String, String, Option<String>)> = transaction
        .query_row(
            "SELECT source, access_level, name, rename_scope FROM calendars WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?;
    let Some((source, access_level, current, scope)) = current else {
        return Err(Error::NotFound);
    };
    let writable = matches!(access_level.as_str(), "owner" | "writer");
    let allowed = match scope.as_deref().and_then(RenameScope::from_db) {
        Some(RenameScope::Shared) => writable,
        Some(RenameScope::Personal) => true,
        None => false,
    };
    if source == "local" || !allowed {
        return Err(Error::Invalid("This calendar cannot be renamed."));
    }
    if name != current {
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
    let calendar = transaction.query_row(
        "SELECT c.id, c.name, c.color, c.source, c.access_level, c.visible, c.is_default, c.account_id, a.email, c.rename_scope, c.pending_name IS NOT NULL, c.rename_failed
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
        rename_scope: row
            .get::<_, Option<String>>(9)?
            .as_deref()
            .and_then(RenameScope::from_db),
        rename_pending: row.get(10)?,
        rename_failed: row.get(11)?,
    })
}
