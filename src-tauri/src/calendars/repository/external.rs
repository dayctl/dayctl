use super::super::model::{ExternalCalendar, RenameScope};
use super::format_timestamp;
use super::presentation::{ensure_default_calendar, valid_color, validate_name};
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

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
    if !calendars.is_empty() {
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
    forget_inaccessible(&transaction, account_id)?;
    ensure_default_calendar(&transaction)?;
    transaction.commit()?;
    Ok(())
}

pub fn discard_inaccessible(connection: &mut Connection, id: &str) -> Result<()> {
    let transaction = connection.transaction()?;
    let account_id: String = transaction
        .query_row(
            "SELECT account_id FROM calendars
             WHERE id = ?1 AND account_id IS NOT NULL AND sync_enabled = 0",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::Invalid("This calendar is still available."))?;
    for statement in [
        "DELETE FROM event_responses WHERE event_id IN (SELECT id FROM events WHERE calendar_id = ?1)",
        "DELETE FROM sync_conflicts WHERE calendar_id = ?1",
        "DELETE FROM sync_outbox WHERE calendar_id = ?1",
        "UPDATE calendars SET pending_name = NULL, name = COALESCE(remote_name, name) WHERE id = ?1",
    ] {
        transaction.execute(statement, [id])?;
    }
    forget_inaccessible(&transaction, &account_id)?;
    transaction.commit()?;
    Ok(())
}

pub(super) fn forget_inaccessible(connection: &Connection, account_id: &str) -> Result<()> {
    connection.execute(
        "DELETE FROM events WHERE calendar_id IN
           (SELECT id FROM calendars WHERE account_id = ?1 AND sync_enabled = 0)
         AND NOT EXISTS (SELECT 1 FROM sync_outbox o WHERE o.event_id = events.id)
         AND NOT EXISTS (SELECT 1 FROM sync_conflicts f WHERE f.event_id = events.id)
         AND NOT EXISTS (SELECT 1 FROM event_responses r WHERE r.event_id = events.id)",
        [account_id],
    )?;
    connection.execute(
        "DELETE FROM series_masters WHERE calendar_id IN
           (SELECT id FROM calendars WHERE account_id = ?1 AND sync_enabled = 0)",
        [account_id],
    )?;
    connection.execute(
        "UPDATE calendar_sync_state SET sync_token = NULL WHERE calendar_id IN
           (SELECT id FROM calendars WHERE account_id = ?1 AND sync_enabled = 0)",
        [account_id],
    )?;
    Ok(())
}

pub(super) fn reconcile_name(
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
