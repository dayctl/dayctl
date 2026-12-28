use super::{Account, format_timestamp, manages_calendars};
use crate::database::{Error, Result};
use crate::providers::ProviderId;
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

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
                    id: row.get(0)?, provider: row.get(1)?, email: row.get(2)?,
                    display_name: row.get(3)?, status: row.get(4)?, last_synced_at: row.get(5)?,
                    server_url: (!authority.is_empty()).then(|| authority.to_owned()),
                    sync_error_code: None, calendar_count: 0, failed_calendar_count: 0,
                    failed_change_count: 0,
                    partial_change_count: 0,
                    uncertain_change_count: 0,
                    pending_rename_count: 0,
                    manages_calendars: false,
                    sync_error: row.get(6)?, pending_count: row.get(7)?, conflict_count: row.get(8)?,
                })
            },
        )
        .map_err(Into::into)
}

pub fn reconnect_subject(
    connection: &Connection,
    provider: ProviderId,
    id: &str,
) -> Result<String> {
    connection
        .query_row(
            "SELECT provider_subject FROM accounts WHERE id = ?1 AND provider = ?2",
            [id, provider.as_str()],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)
}

pub(super) fn refuse_unconfirmed_loss(
    connection: &Connection,
    id: &str,
    confirmed: Option<u32>,
) -> Result<()> {
    let provider: ProviderId =
        connection.query_row("SELECT provider FROM accounts WHERE id = ?1", [id], |row| {
            row.get(0)
        })?;
    let (exists, counted): (bool, u32) = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 UNION ALL SELECT 1 FROM sync_conflicts WHERE account_id = ?1
           UNION ALL SELECT 1 FROM event_responses r JOIN external_event_links l ON l.event_id = r.event_id WHERE l.account_id = ?1
           UNION ALL SELECT 1 FROM calendars WHERE account_id = ?1 AND pending_name IS NOT NULL AND ?2),
         (SELECT count(*) FROM sync_outbox WHERE account_id = ?1 AND status != 'conflict')
           + (SELECT count(*) FROM sync_conflicts WHERE account_id = ?1)
           + (SELECT count(*) FROM event_responses r JOIN external_event_links l ON l.event_id = r.event_id WHERE l.account_id = ?1)
           + (SELECT count(*) FROM calendars WHERE account_id = ?1 AND pending_name IS NOT NULL AND ?2)",
        params![
            id,
            provider.capabilities().rename_calendars || manages_calendars(connection, id)?
        ],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    match confirmed {
        _ if !exists => Ok(()),
        Some(confirmed) if confirmed == counted && counted > 0 => Ok(()),
        Some(_) => Err(Error::Invalid(
            "The unsent changes are different now. Review them and disconnect again.",
        )),
        None => Err(Error::Invalid(
            "Resolve or discard pending calendar changes before disconnecting.",
        )),
    }
}

pub fn disconnect(connection: &mut Connection, id: &str, discard: Option<u32>) -> Result<()> {
    let transaction = connection.transaction()?;
    let exists: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM accounts WHERE id = ?1)",
        [id],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(Error::NotFound);
    }
    refuse_unconfirmed_loss(&transaction, id, discard)?;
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
    discard: Option<u32>,
) -> Result<(crate::providers::ProviderAccountIdentity, bool)> {
    let (provider, authority, subject, has_calendars) = connection
        .query_row(
            "SELECT provider, provider_authority, provider_subject, EXISTS(SELECT 1 FROM calendars WHERE account_id = accounts.id) FROM accounts WHERE id = ?1",
            [id],
            |row| Ok((row.get(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, bool>(3)?)),
        )
        .optional()?
        .ok_or(Error::NotFound)?;
    refuse_unconfirmed_loss(connection, id, discard)?;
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
