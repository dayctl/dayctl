mod connection;
pub use connection::{disconnect, prepare_disconnect, reconnect_subject, upsert, upsert_google};

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ValueRef};
use rusqlite::{Connection, params};
use serde::Serialize;
use time::OffsetDateTime;

use crate::database::{Error, Result};
use crate::providers::{ProviderId, UnknownProvider};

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
    pub pending_rename_count: u32,
    pub manages_calendars: bool,
}

impl FromSql for ProviderId {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        value
            .as_str()?
            .parse()
            .map_err(|error: UnknownProvider| FromSqlError::Other(Box::new(error)))
    }
}

pub fn list(connection: &mut Connection) -> Result<Vec<Account>> {
    let mut statement = connection.prepare(
        "SELECT a.id, a.provider, a.email, a.display_name, a.status, MAX(s.last_success_at),
         MAX(s.last_error_code),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.status IN ('pending', 'retry', 'processing', 'failed'))
           + (SELECT count(*) FROM event_responses r JOIN external_event_links l ON l.event_id = r.event_id WHERE l.account_id = a.id),
         (SELECT count(*) FROM sync_conflicts f WHERE f.account_id = a.id),
         count(c.id), count(s.last_error_code),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.status = 'failed'),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND json_extract(o.progress, '$.replaced')),
         (SELECT count(*) FROM sync_outbox o WHERE o.account_id = a.id AND o.attempt_count > 0
            AND o.status IN ('pending', 'retry') AND json_extract(o.progress, '$.replaced') IS NOT 1),
         a.provider_authority,
         (SELECT count(*) FROM calendars r WHERE r.account_id = a.id AND r.pending_name IS NOT NULL),
         COALESCE((SELECT p.manages_calendars FROM account_permissions p WHERE p.account_id = a.id), 0)
         FROM accounts a LEFT JOIN calendars c ON c.account_id = a.id AND c.sync_enabled = 1
         LEFT JOIN calendar_sync_state s ON s.calendar_id = c.id GROUP BY a.id ORDER BY a.email",
    )?;
    statement
        .query_map([], |row| {
            let provider: ProviderId = row.get(1)?;
            Ok(Account {
                id: row.get(0)?,
                provider,
                email: row.get(2)?,
                display_name: row.get(3)?,
                server_url: Some(row.get::<_, String>(14)?).filter(|url| !url.is_empty()),
                status: row.get(4)?,
                last_synced_at: row.get(5)?,
                sync_error: row
                    .get::<_, Option<String>>(6)?
                    .map(|code| describe(&code, provider)),
                sync_error_code: row.get(6)?,
                pending_count: row.get(7)?,
                conflict_count: row.get(8)?,
                calendar_count: row.get(9)?,
                failed_calendar_count: row.get(10)?,
                failed_change_count: row.get(11)?,
                partial_change_count: row.get(12)?,
                uncertain_change_count: row.get(13)?,
                manages_calendars: row.get(16)?,
                pending_rename_count: if provider.capabilities().rename_calendars || row.get(16)? {
                    row.get(15)?
                } else {
                    0
                },
            })
        })?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

fn describe(code: &str, provider: ProviderId) -> String {
    let (service, calendar) = match provider {
        ProviderId::Google => ("Google", "Google Calendar"),
        ProviderId::Outlook => ("Outlook", "Outlook"),
        ProviderId::Caldav | ProviderId::Ics => ("The calendar server", "The calendar server"),
    };
    match code {
        "credential_rejected" if provider == ProviderId::Ics => "Subscribe to this calendar again.",
        "credential_rejected" => "Reconnect this account to continue.",
        "permission_denied" => return format!("{service} denied access to a calendar."),
        "rate_limited" => {
            return format!("{service} is limiting requests. dayctl will retry.");
        }
        "network_error" | "server_error" => {
            return format!("{calendar} could not be reached. dayctl will retry.");
        }
        "unsupported_resource" => "Some events use features dayctl cannot display yet.",
        "invalid_xml" | "invalid_feed" => {
            "A calendar could not be read completely. dayctl will retry."
        }
        "response_too_large" => "A calendar response was too large to read.",
        "invalid_json"
        | "missing_event_id"
        | "missing_start"
        | "missing_end"
        | "invalid_timestamp"
        | "invalid_date_range"
        | "provider_content_limit" => "Some events could not be imported.",
        "invalid_page_token" | "pagination_limit" | "missing_sync_cursor" | "cursor_expired" => {
            "A calendar could not be read completely. dayctl will retry."
        }
        "private_address" | "forbidden_address" => {
            "The calendar address now points to a network dayctl may not use."
        }
        "not_found" if provider == ProviderId::Ics => {
            "The calendar no longer exists at its address."
        }
        "not_found" => "A calendar or event no longer exists in the account.",

        message if message.contains(' ') => return message.to_owned(),
        _ => "Synchronization failed. dayctl will retry.",
    }
    .to_owned()
}

pub fn manages_calendars(connection: &Connection, id: &str) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM account_permissions WHERE account_id = ?1 AND manages_calendars = 1)",
            [id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub fn set_scheduling_addresses(
    connection: &Connection,
    id: &str,
    addresses: &[String],
) -> Result<()> {
    connection.execute(
        "INSERT INTO account_permissions (account_id, scheduling_addresses) VALUES (?1, ?2)
         ON CONFLICT(account_id) DO UPDATE SET scheduling_addresses = excluded.scheduling_addresses",
        rusqlite::params![id, serde_json::json!(addresses).to_string()],
    )?;
    Ok(())
}

pub fn set_manages_calendars(connection: &Connection, id: &str, manages: bool) -> Result<()> {
    connection.execute(
        "INSERT INTO account_permissions (account_id, manages_calendars) VALUES (?1, ?2)
         ON CONFLICT(account_id) DO UPDATE SET manages_calendars = excluded.manages_calendars",
        params![id, manages],
    )?;
    Ok(())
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
