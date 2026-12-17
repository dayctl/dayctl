use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::database::{Error, Result};
use crate::providers::ProviderId;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub provider: ProviderId,
    pub email: String,
    pub display_name: Option<String>,
    pub server_url: Option<String>,
    pub status: String,
    pub last_synced_at: Option<String>,
    pub sync_error: Option<String>,
    pub sync_error_code: Option<String>,
    pub calendar_count: u32,
    pub failed_calendar_count: u32,
    pub failed_change_count: u32,
    pub partial_change_count: u32,
    pub uncertain_change_count: u32,
    pub pending_count: u32,
    pub conflict_count: u32,
}

pub fn list(connection: &mut Connection) -> Result<Vec<Account>> {
    let mut statement = connection.prepare(
        "SELECT a.id, a.provider, a.email, a.display_name, a.status, MAX(s.last_success_at),
         MAX(s.last_error_code),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.status IN ('pending', 'retry', 'processing', 'failed')),
         (SELECT count(*) FROM sync_conflicts f WHERE f.account_id = a.id),
         count(c.id), count(s.last_error_code),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.status = 'failed'),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND json_extract(o.progress, '$.replaced')),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.attempt_count > 0
            AND o.status IN ('pending', 'retry') AND json_extract(o.progress, '$.replaced') IS NOT 1),
         a.provider_authority
         FROM accounts a LEFT JOIN calendars c ON c.account_id = a.id AND c.sync_enabled = 1
         LEFT JOIN calendar_sync_state s ON s.calendar_id = c.id GROUP BY a.id ORDER BY a.email",
    )?;
    statement
        .query_map([], |row| {
            Ok(Account {
                id: row.get(0)?,
                provider: row
                    .get::<_, String>(1)?
                    .parse()
                    .map_err(|_| rusqlite::Error::InvalidQuery)?,
                email: row.get(2)?,
                display_name: row.get(3)?,
                server_url: Some(row.get::<_, String>(14)?).filter(|url| !url.is_empty()),
                status: row.get(4)?,
                last_synced_at: row.get(5)?,
                sync_error: row.get::<_, Option<String>>(6)?.map(|code| {
                    let message = describe(&code);
                    if row
                        .get_ref(1)
                        .is_ok_and(|value| value.as_str() == Ok("caldav"))
                    {
                        message
                            .replace("Google Calendar", "The calendar server")
                            .replace("Google", "the calendar server")
                    } else {
                        message
                    }
                }),
                sync_error_code: row.get(6)?,
                pending_count: row.get(7)?,
                conflict_count: row.get(8)?,
                calendar_count: row.get(9)?,
                failed_calendar_count: row.get(10)?,
                failed_change_count: row.get(11)?,
                partial_change_count: row.get(12)?,
                uncertain_change_count: row.get(13)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

fn describe(code: &str) -> String {
    match code {
        "credential_rejected" => "Reconnect this account to continue.",
        "permission_denied" => "Google denied access to a calendar.",
        "rate_limited" => "Google is limiting requests. Yellowey will retry.",
        "network_error" | "server_error" => {
            "Google Calendar could not be reached. Yellowey will retry."
        }
        "unsupported_resource" => "Some events use features Yellowey cannot display yet.",
        "invalid_xml" => "A calendar could not be read completely. Yellowey will retry.",
        "response_too_large" => "A calendar response was too large to read.",
        "invalid_json"
        | "missing_event_id"
        | "missing_start"
        | "missing_end"
        | "invalid_timestamp"
        | "invalid_date_range"
        | "provider_content_limit" => "Some events could not be imported.",
        "invalid_page_token" | "pagination_limit" | "missing_sync_cursor" | "cursor_expired" => {
            "A calendar could not be read completely. Yellowey will retry."
        }
        "not_found" => "A calendar or event no longer exists in Google.",

        message if message.contains(' ') => return message.to_owned(),
        _ => "Synchronization failed. Yellowey will retry.",
    }
    .to_owned()
}

pub fn upsert_google(
    connection: &mut Connection,
    subject: &str,
    email: &str,
    display_name: Option<&str>,
) -> Result<Account> {
    upsert(
        connection,
        ProviderId::Google,
        "",
        subject,
        email,
        display_name,
    )
}

pub fn upsert(
    connection: &mut Connection,
    provider: ProviderId,
    authority: &str,
    subject: &str,
    email: &str,
    display_name: Option<&str>,
) -> Result<Account> {
    if subject.is_empty() || subject.len() > 255 || email.is_empty() || email.len() > 320 {
        return Err(Error::Invalid("Account identity is invalid."));
    }
    let id = Uuid::new_v4().to_string();
    let now = format_timestamp(OffsetDateTime::now_utc());
    connection
        .query_row(
            "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, display_name, status, created_at, updated_at)
             VALUES (?1, ?6, ?7, ?2, ?3, ?4, 'connected', ?5, ?5)
             ON CONFLICT(provider, provider_authority, provider_subject) DO UPDATE SET
               email = excluded.email, display_name = excluded.display_name,
               status = 'connected', updated_at = excluded.updated_at
             RETURNING id, provider, email, display_name, status, NULL, NULL, 0, 0",
            params![id, subject, email, display_name, now, provider.as_str(), authority],
            |row| {
                Ok(Account {
                    id: row.get(0)?, provider: row.get::<_, String>(1)?.parse().map_err(|_| rusqlite::Error::InvalidQuery)?, email: row.get(2)?,
                    display_name: row.get(3)?, status: row.get(4)?, last_synced_at: row.get(5)?,
                    server_url: (!authority.is_empty()).then(|| authority.to_owned()),
                    sync_error_code: None, calendar_count: 0, failed_calendar_count: 0,
                    failed_change_count: 0,
                    partial_change_count: 0,
                    uncertain_change_count: 0,
                    sync_error: row.get(6)?, pending_count: row.get(7)?, conflict_count: row.get(8)?,
                })
            },
        )
        .map_err(Into::into)
}

pub fn disconnect(connection: &mut Connection, id: &str) -> Result<()> {
    let transaction = connection.transaction()?;
    let exists: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM accounts WHERE id = ?1)",
        [id],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(Error::NotFound);
    }
    let pending: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 UNION ALL SELECT 1 FROM sync_conflicts WHERE account_id = ?1)",
        [id],
        |row| row.get(0),
    )?;
    if pending {
        return Err(Error::Invalid(
            "Resolve or discard pending calendar changes before disconnecting.",
        ));
    }
    transaction.execute(
        "DELETE FROM events WHERE calendar_id IN (SELECT id FROM calendars WHERE account_id = ?1)",
        [id],
    )?;
    transaction.execute("DELETE FROM accounts WHERE id = ?1", [id])?;
    crate::calendars::repository::ensure_default_calendar(&transaction)?;
    transaction.commit()?;
    Ok(())
}

pub fn prepare_disconnect(
    connection: &Connection,
    id: &str,
) -> Result<(crate::providers::ProviderAccountIdentity, bool)> {
    let (provider, authority, subject, has_calendars) = connection
        .query_row(
            "SELECT provider, provider_authority, provider_subject, EXISTS(SELECT 1 FROM calendars WHERE account_id = accounts.id) FROM accounts WHERE id = ?1",
            [id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, bool>(3)?)),
        )
        .optional()?
        .ok_or(Error::NotFound)?;
    let pending: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 UNION ALL SELECT 1 FROM sync_conflicts WHERE account_id = ?1)",
        [id],
        |row| row.get(0),
    )?;
    if pending {
        return Err(Error::Invalid(
            "Resolve or discard pending calendar changes before disconnecting.",
        ));
    }
    let provider = provider
        .parse()
        .map_err(|_| Error::Invalid("This account uses an unknown calendar provider."))?;
    Ok((
        crate::providers::ProviderAccountIdentity {
            account_id: id.to_owned(),
            provider,
            authority: (!authority.is_empty()).then_some(authority),
            subject,
        },
        has_calendars,
    ))
}

pub fn reconnect_subject(connection: &Connection, id: &str) -> Result<String> {
    connection
        .query_row(
            "SELECT provider_subject FROM accounts WHERE id = ?1 AND provider = 'google'",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)
}

pub fn update_status(connection: &Connection, id: &str, status: &str) -> Result<()> {
    if !["connected", "offline", "attention", "revoked"].contains(&status) {
        return Err(Error::Invalid("Invalid account status."));
    }
    let updated = connection.execute(
        "UPDATE accounts SET status = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, status, format_timestamp(OffsetDateTime::now_utc())],
    )?;
    if updated == 0 {
        return Err(Error::NotFound);
    }
    Ok(())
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
