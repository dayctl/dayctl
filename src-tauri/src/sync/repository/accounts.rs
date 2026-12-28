use super::model::SyncTarget;
use super::{format_datetime, now};
use crate::database::{Error, Result};
use crate::providers::{ProviderAccountIdentity, ProviderId};
use rusqlite::{Connection, OptionalExtension, params};
use std::time::Duration;
use time::OffsetDateTime;

pub fn account_identity(
    connection: &Connection,
    account_id: &str,
) -> Result<ProviderAccountIdentity> {
    identity(connection, account_id, false)
}

pub fn stored_account_identity(
    connection: &Connection,
    account_id: &str,
) -> Result<ProviderAccountIdentity> {
    identity(connection, account_id, true)
}

pub(super) fn identity(
    connection: &Connection,
    account_id: &str,
    include_revoked: bool,
) -> Result<ProviderAccountIdentity> {
    connection.query_row(
            "SELECT provider, provider_authority, provider_subject FROM accounts WHERE id = ?1 AND (?2 OR status IN ('connected', 'offline', 'attention'))",
            rusqlite::params![account_id, include_revoked],
            |row| {
                let provider: String = row.get(0)?;
                let provider = provider.parse::<ProviderId>().map_err(|_| rusqlite::Error::InvalidQuery)?;
                let authority: String = row.get(1)?;
                Ok(ProviderAccountIdentity { account_id: account_id.to_owned(), provider, authority: (!authority.is_empty()).then_some(authority), subject: row.get(2)? })
            },
        ).optional()?.ok_or(Error::NotFound)
}

pub fn connected_account_ids(connection: &Connection) -> Result<Vec<String>> {
    let mut statement = connection.prepare(
        "SELECT id FROM accounts WHERE provider IN ('google', 'caldav') AND status IN ('connected', 'offline', 'attention') ORDER BY id",
    )?;
    statement
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn targets(connection: &Connection, account_id: &str) -> Result<Vec<SyncTarget>> {
    account_identity(connection, account_id)?;
    let mut statement = connection.prepare(
        "SELECT c.id, c.provider_calendar_id, c.source, c.access_level, s.sync_token, s.generation, s.retry_after
         FROM calendars c LEFT JOIN calendar_sync_state s ON s.calendar_id = c.id
         WHERE c.account_id = ?1 AND c.source IN ('google', 'caldav') AND c.sync_enabled = 1
         ORDER BY c.id",
    )?;
    statement
        .query_map([account_id], |row| {
            Ok(SyncTarget {
                account_id: account_id.to_owned(),
                calendar_id: row.get(0)?,
                provider_calendar_id: row.get(1)?,
                provider: row.get(2)?,
                access_level: row.get(3)?,
                sync_token: row.get(4)?,
                generation: row.get::<_, Option<i64>>(5)?.unwrap_or(0),
                retry_after: row.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn record_attempt(connection: &Connection, target: &SyncTarget) -> Result<()> {
    connection.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, last_attempt_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(calendar_id) DO UPDATE SET last_attempt_at = excluded.last_attempt_at",
        params![target.calendar_id, target.account_id, now()],
    )?;
    Ok(())
}

pub fn retry_deferred(target: &SyncTarget) -> bool {
    let current = now();
    target
        .retry_after
        .as_deref()
        .is_some_and(|retry_after| retry_after > current.as_str())
}

pub fn set_retry_after(
    connection: &Connection,
    target: &SyncTarget,
    delay: Duration,
) -> Result<()> {
    let retry_at = format_datetime(
        OffsetDateTime::now_utc() + time::Duration::seconds(delay.as_secs() as i64),
    );
    connection.execute(
        "UPDATE calendar_sync_state SET retry_after = ?2 WHERE calendar_id = ?1",
        params![target.calendar_id, retry_at],
    )?;
    Ok(())
}

pub fn record_error(connection: &Connection, target: &SyncTarget, code: &str) -> Result<()> {
    let failures: u32 = connection
        .query_row(
            "SELECT failure_count FROM calendar_sync_state WHERE calendar_id = ?1",
            [&target.calendar_id],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(0);
    let base = 2_u64.pow(failures.min(8)).min(300);
    let jitter = (OffsetDateTime::now_utc()
        .unix_timestamp_nanos()
        .unsigned_abs() as u64)
        % (base / 4 + 1);
    let retry_at = format_datetime(
        OffsetDateTime::now_utc() + time::Duration::seconds((base + jitter).min(300) as i64),
    );
    let existing_retry: Option<String> = connection
        .query_row(
            "SELECT retry_after FROM calendar_sync_state WHERE calendar_id = ?1",
            [&target.calendar_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let retry_at = existing_retry
        .filter(|value| value.as_str() > now().as_str())
        .unwrap_or(retry_at);
    connection.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, last_error_code, failure_count, retry_after)
         VALUES (?1, ?2, ?3, 1, ?4)
         ON CONFLICT(calendar_id) DO UPDATE SET last_error_code = excluded.last_error_code,
           failure_count = calendar_sync_state.failure_count + 1,
           retry_after = excluded.retry_after",
        params![target.calendar_id, target.account_id, code, retry_at],
    )?;
    Ok(())
}

pub fn record_unavailable(connection: &Connection, target: &SyncTarget, code: &str) -> Result<()> {
    connection.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, last_error_code)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(calendar_id) DO UPDATE SET last_error_code = excluded.last_error_code",
        params![target.calendar_id, target.account_id, code],
    )?;
    Ok(())
}
