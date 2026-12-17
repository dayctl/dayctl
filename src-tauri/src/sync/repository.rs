use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::time::Duration;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::database::{Error, Result};
use crate::events::model::EventInput;
use crate::providers::{ProviderAccountIdentity, ProviderId};

#[derive(Clone, Debug)]
pub struct SyncTarget {
    pub account_id: String,
    pub calendar_id: String,
    pub provider_calendar_id: String,
    pub provider: String,
    pub access_level: String,
    pub sync_token: Option<String>,
    pub generation: i64,
    pub retry_after: Option<String>,
}

#[derive(Clone, Debug)]
pub struct RemoteEvent {
    pub provider_event_id: String,
    pub etag: Option<String>,
    pub payload: String,
    pub recurrence: Option<String>,
    pub content: Option<EventInput>,
    pub deleted: bool,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct EventChanges {
    pub inserted: usize,
    pub updated: usize,
    pub deleted: usize,
}

impl EventChanges {
    pub fn add(&mut self, other: Self) {
        self.inserted += other.inserted;
        self.updated += other.updated;
        self.deleted += other.deleted;
    }
}

#[derive(Clone, Debug)]
pub struct OutboxItem {
    pub id: String,
    pub account_id: String,
    pub calendar_id: String,
    pub provider_calendar_id: String,
    pub provider: String,
    pub event_id: String,
    pub provider_event_id: Option<String>,
    pub operation: String,
    pub base_etag: Option<String>,
    pub mutation: String,

    pub progress: Option<String>,
    pub attempt_count: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ConflictLocal {
    pub(super) content: EventInput,
    pub(super) deleted: bool,
}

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

fn identity(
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

pub fn begin_full_sync(connection: &mut Connection, target: &SyncTarget) -> Result<i64> {
    let transaction = connection.transaction()?;
    transaction.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, generation)
         VALUES (?1, ?2, 1)
         ON CONFLICT(calendar_id) DO UPDATE SET
           generation = calendar_sync_state.generation + 1,
           last_error_code = NULL",
        params![target.calendar_id, target.account_id],
    )?;
    let generation = transaction.query_row(
        "SELECT generation FROM calendar_sync_state WHERE calendar_id = ?1",
        [&target.calendar_id],
        |row| row.get(0),
    )?;
    transaction.commit()?;
    Ok(generation)
}

pub fn persist_page(
    connection: &mut Connection,
    target: &SyncTarget,
    generation: i64,
    events: Vec<RemoteEvent>,
) -> Result<EventChanges> {
    let transaction = connection.transaction()?;
    let mut changes = EventChanges::default();
    for event in events {
        if event.provider_event_id.is_empty() || event.provider_event_id.len() > 1024 {
            continue;
        }
        let link = transaction
            .query_row(
                "SELECT event_id, etag FROM external_event_links
                 WHERE account_id = ?1 AND calendar_id = ?2 AND provider_event_id = ?3",
                params![
                    target.account_id,
                    target.calendar_id,
                    event.provider_event_id
                ],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)),
            )
            .optional()?;
        if event.deleted {
            if let Some((event_id, _current_etag)) = link {
                let pending = has_pending(&transaction, target, &event_id)?;
                if pending {
                    let base_etag: Option<String> = transaction.query_row(
                        "SELECT base_etag FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3 ORDER BY created_at LIMIT 1",
                        params![target.account_id, target.calendar_id, event_id],
                        |row| row.get(0),
                    ).optional()?.flatten();
                    if base_etag != event.etag {
                        record_conflict(&transaction, target, &event_id, None, &event.etag)?;
                        changes.updated += 1;
                    }
                } else {
                    changes.deleted += transaction.execute(
                        "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2)
                         WHERE id = ?1",
                        params![event_id, now()],
                    )?;
                }
                update_link(&transaction, target, generation, &event)?;
            }
            continue;
        }

        let Some(content) = event.content.as_ref() else {
            if target.provider == "caldav" {
                retain_resource(&transaction, target, generation, &event.provider_event_id)?;
                continue;
            }
            return Err(Error::Invalid("The provider returned an invalid event."));
        };

        let Some((event_id, current_etag)) = link else {
            if has_unconfirmed_create(&transaction, target, &event.provider_event_id)? {
                continue;
            }
            let event_id = Uuid::new_v4().to_string();
            insert_event(&transaction, target, generation, &event_id, content, &event)?;
            changes.inserted += 1;
            continue;
        };
        if has_pending(&transaction, target, &event_id)? {
            let base_etag: Option<String> = transaction.query_row(
                "SELECT base_etag FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3 ORDER BY created_at LIMIT 1",
                params![target.account_id, target.calendar_id, event_id],
                |row| row.get(0),
            ).optional()?.flatten();
            if base_etag != event.etag {
                record_conflict(&transaction, target, &event_id, Some(&event), &event.etag)?;
                changes.updated += 1;
            }
        } else if current_etag != event.etag || target.provider == "caldav" {
            update_event(&transaction, target, generation, &event_id, content, &event)?;
            changes.updated += 1;
        } else {
            update_link(&transaction, target, generation, &event)?;
        }
    }
    transaction.commit()?;
    Ok(changes)
}

fn retain_resource(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    name: &str,
) -> Result<()> {
    transaction.execute(
        "UPDATE external_event_links SET generation = ?4
         WHERE account_id = ?1 AND calendar_id = ?2
         AND (provider_event_id = ?3 OR substr(provider_event_id, 1, length(?3) + 1) = ?3 || '#')",
        params![target.account_id, target.calendar_id, name, generation],
    )?;
    Ok(())
}

pub fn finish_sync(
    connection: &mut Connection,
    target: &SyncTarget,
    generation: i64,
    sync_token: &str,
    full: bool,
) -> Result<EventChanges> {
    let transaction = connection.transaction()?;
    let mut changes = EventChanges::default();
    if full {
        let mut statement = transaction.prepare(
            "SELECT event_id FROM external_event_links
             WHERE account_id = ?1 AND calendar_id = ?2 AND generation != ?3
             AND json_extract(provider_payload, '$.recurrence') IS NULL",
        )?;
        let stale = statement
            .query_map(
                params![target.account_id, target.calendar_id, generation],
                |row| row.get::<_, String>(0),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        drop(statement);
        for event_id in stale {
            if has_pending(&transaction, target, &event_id)? {
                record_conflict(&transaction, target, &event_id, None, &None)?;
            } else {
                changes.deleted += transaction.execute(
                    "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
                    params![event_id, now()],
                )?;
            }
        }
    }
    transaction.execute(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, sync_token, last_success_at,
         last_error_code, retry_after, generation)
         VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5)
         ON CONFLICT(calendar_id) DO UPDATE SET sync_token = excluded.sync_token,
           last_success_at = excluded.last_success_at, last_error_code = NULL,
           retry_after = NULL, failure_count = 0, generation = excluded.generation",
        params![
            target.calendar_id,
            target.account_id,
            sync_token,
            now(),
            generation
        ],
    )?;
    transaction.commit()?;
    Ok(changes)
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

const HELD_BY_CONFLICT: &str = "EXISTS (SELECT 1 FROM sync_conflicts f
 WHERE f.account_id = o.account_id AND f.calendar_id = o.calendar_id AND f.event_id = o.event_id
 AND NOT (f.resolution_status = 'queued' AND f.resolution_event_id IS o.event_id))";

/// A change to an occurrence of a new series waits until the series exists.
const HELD_BY_CREATION: &str = "(json_extract(o.mutation, '$.mutation.kind') = 'occurrence'
 AND EXISTS (SELECT 1 FROM sync_outbox series WHERE series.event_id = o.event_id
 AND json_extract(series.mutation, '$.mutation.kind') = 'upsert'))";

/// An unfinished split also holds changes to the occurrences of its replacement,
/// whose ID is the outbox record's.
const HELD_BY_SERIES: &str = "EXISTS (SELECT 1 FROM sync_outbox other
 JOIN external_event_links theirs ON theirs.event_id = other.event_id
 JOIN external_event_links mine ON mine.event_id = o.event_id
 WHERE other.account_id = o.account_id AND other.calendar_id = o.calendar_id
 AND other.event_id != o.event_id
 AND (json_extract(theirs.provider_payload, '$.recurringEventId')
     = json_extract(mine.provider_payload, '$.recurringEventId')
   OR json_extract(mine.provider_payload, '$.recurringEventId') = replace(other.id, '-', ''))
 AND (other.status IN ('pending', 'retry', 'processing', 'conflict')
   OR (other.status = 'failed' AND json_extract(other.progress, '$.replaced')))
 AND (json_extract(other.mutation, '$.mutation.series') IS NOT NULL
   OR json_extract(o.mutation, '$.mutation.series') IS NOT NULL)
 AND (other.status IN ('conflict', 'failed')
   OR (other.created_at, other.rowid) < (o.created_at, o.rowid)))";

pub fn pending_outbox(connection: &Connection, target: &SyncTarget) -> Result<Vec<OutboxItem>> {
    let mut statement = connection.prepare(&format!(
        "SELECT o.id, o.account_id, o.calendar_id, c.provider_calendar_id, c.source, o.event_id,
         l.provider_event_id, o.operation, o.base_etag, o.mutation, o.attempt_count FROM sync_outbox o
         JOIN calendars c ON c.id = o.calendar_id LEFT JOIN external_event_links l ON l.event_id = o.event_id
         WHERE o.account_id = ?1 AND o.calendar_id = ?2 AND o.status IN ('pending', 'retry')
         AND (o.retry_after IS NULL OR o.retry_after <= ?3) AND NOT {HELD_BY_CONFLICT}
         AND NOT {HELD_BY_CREATION}
         ORDER BY o.created_at, o.rowid"
    ))?;
    statement
        .query_map(
            params![target.account_id, target.calendar_id, now()],
            |row| {
                Ok(OutboxItem {
                    id: row.get(0)?,
                    account_id: row.get(1)?,
                    calendar_id: row.get(2)?,
                    provider_calendar_id: row.get(3)?,
                    provider: row.get(4)?,
                    event_id: row.get(5)?,
                    provider_event_id: row.get(6)?,
                    operation: row.get(7)?,
                    base_etag: row.get(8)?,
                    mutation: row.get(9)?,
                    progress: None,
                    attempt_count: row.get(10)?,
                })
            },
        )?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn complete_outbox(
    connection: &mut Connection,
    item: &OutboxItem,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    if let Some(remote) = remote {
        let event_id = item.event_id.as_str();
        insert_link(
            &transaction,
            &SyncTarget {
                account_id: item.account_id.clone(),
                calendar_id: item.calendar_id.clone(),
                provider_calendar_id: item.provider_calendar_id.clone(),
                provider: item.provider.clone(),
                access_level: "writer".to_owned(),
                sync_token: None,
                generation: 0,
                retry_after: None,
            },
            0,
            event_id,
            remote,
        )?;
    }
    transaction.execute("DELETE FROM sync_outbox WHERE id = ?1", [&item.id])?;

    if let Some(remote) = remote {
        transaction.execute(
            "UPDATE sync_outbox SET base_etag = ?3 WHERE event_id = ?1 AND base_etag IS ?2
             AND status IN ('pending', 'retry')",
            params![item.event_id, item.base_etag, remote.etag],
        )?;
    }
    transaction.execute(
        "DELETE FROM sync_conflicts WHERE account_id = ?1 AND calendar_id = ?2
         AND resolution_status = 'queued' AND resolution_event_id = ?3",
        params![item.account_id, item.calendar_id, item.event_id],
    )?;

    if remote.is_some_and(|remote| remote.recurrence.is_some()) {
        // Changes to single occurrences keep the link: it names the series to them.
        let (queued, occurrences): (i64, i64) = transaction.query_row(
            "SELECT count(*), count(*) FILTER (WHERE
             json_extract(mutation, '$.mutation.kind') = 'occurrence')
             FROM sync_outbox WHERE event_id = ?1",
            [&item.event_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        if queued == occurrences {
            if queued == 0 {
                transaction.execute(
                    "DELETE FROM external_event_links WHERE event_id = ?1",
                    [&item.event_id],
                )?;
            }
            transaction.execute(
                "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
                params![item.event_id, now()],
            )?;
        }
    }
    transaction.commit()?;
    Ok(())
}

/// One CalDAV resource holds every occurrence under one ETag, so a write by this
/// client moves the revision its other occurrences and queued changes rest on.
pub fn advance_resource(
    connection: &Connection,
    item: &OutboxItem,
    next: Option<&str>,
) -> Result<()> {
    let (Some(previous), Some(next), Some(id), "caldav") = (
        item.base_etag.as_deref(),
        next,
        item.provider_event_id.as_deref(),
        item.provider.as_str(),
    ) else {
        return Ok(());
    };
    let name = id.split_once('#').map_or(id, |(name, _)| name);
    let members = "SELECT event_id FROM external_event_links WHERE calendar_id = ?1
         AND (provider_event_id = ?2 OR substr(provider_event_id, 1, length(?2) + 1) = ?2 || '#')";

    connection.execute(
        &format!(
            "UPDATE sync_outbox SET base_etag = ?4 WHERE base_etag = ?3 AND event_id IN ({members})"
        ),
        params![item.calendar_id, name, previous, next],
    )?;
    connection.execute(
        &format!(
            "UPDATE external_event_links SET etag = ?4 WHERE etag = ?3 AND event_id IN ({members})"
        ),
        params![item.calendar_id, name, previous, next],
    )?;
    Ok(())
}

pub fn claim_outbox(connection: &Connection, item: &OutboxItem) -> Result<Option<OutboxItem>> {
    let claimed = connection.execute(
        &format!(
            "UPDATE sync_outbox AS o SET status = 'processing', updated_at = ?2 WHERE o.id = ?1
             AND o.status IN ('pending', 'retry') AND (o.retry_after IS NULL OR o.retry_after <= ?2)
             AND NOT {HELD_BY_CONFLICT}
             AND NOT EXISTS (SELECT 1 FROM sync_outbox earlier WHERE earlier.account_id = o.account_id
               AND earlier.calendar_id = o.calendar_id AND earlier.event_id = o.event_id
               AND earlier.status IN ('pending', 'retry', 'processing')
               AND (earlier.created_at, earlier.rowid) < (o.created_at, o.rowid))
             AND NOT {HELD_BY_SERIES} AND NOT {HELD_BY_CREATION}"
        ),
        params![item.id, now()],
    )?;
    if claimed != 1 {
        return Ok(None);
    }
    let mut current = item.clone();
    (
        current.provider_event_id,
        current.base_etag,
        current.mutation,
        current.progress,
    ) = connection.query_row(
        "SELECT l.provider_event_id, o.base_etag, o.mutation, o.progress FROM sync_outbox o
         LEFT JOIN external_event_links l ON l.event_id = o.event_id WHERE o.id = ?1",
        [&item.id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    )?;
    Ok(Some(current))
}

pub fn fail_outbox(
    connection: &Connection,
    item: &OutboxItem,
    status: &str,
    retry_after: Option<Duration>,
) -> Result<()> {
    let base = 2_u64.pow(item.attempt_count.min(8)).min(300);
    let jitter = (OffsetDateTime::now_utc()
        .unix_timestamp_nanos()
        .unsigned_abs() as u64)
        % (base / 4 + 1);
    let delay = retry_after.unwrap_or_else(|| Duration::from_secs((base + jitter).min(300)));
    let retry_at = (status == "retry").then(|| {
        format_datetime(OffsetDateTime::now_utc() + time::Duration::seconds(delay.as_secs() as i64))
    });
    connection.execute(
        "UPDATE sync_outbox SET status = ?2, attempt_count = attempt_count + 1,
         retry_after = ?3, updated_at = ?4 WHERE id = ?1",
        params![item.id, status, retry_at, now()],
    )?;
    if status == "failed" {
        connection.execute(
            "UPDATE sync_conflicts SET resolution_status = 'failed', revision = ?3, updated_at = ?2
             WHERE resolution_status = 'queued' AND resolution_event_id = ?1",
            params![item.event_id, now(), Uuid::new_v4().to_string()],
        )?;
    }
    Ok(())
}

pub fn record_outbox_conflict(
    connection: &mut Connection,
    item: &OutboxItem,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let target = SyncTarget {
        account_id: item.account_id.clone(),
        calendar_id: item.calendar_id.clone(),
        provider_calendar_id: item.provider_calendar_id.clone(),
        provider: item.provider.clone(),
        access_level: "writer".to_owned(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };
    record_conflict(
        &transaction,
        &target,
        &item.event_id,
        remote,
        &remote.and_then(|event| event.etag.clone()),
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn save_progress(connection: &Connection, outbox_id: &str, progress: &str) -> Result<()> {
    connection.execute(
        "UPDATE sync_outbox SET progress = ?2 WHERE id = ?1",
        params![outbox_id, progress],
    )?;
    Ok(())
}

pub fn record_create_conflict(
    connection: &mut Connection,
    item: &OutboxItem,
    remote: &RemoteEvent,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let target = SyncTarget {
        account_id: item.account_id.clone(),
        calendar_id: item.calendar_id.clone(),
        provider_calendar_id: item.provider_calendar_id.clone(),
        provider: item.provider.clone(),
        access_level: "writer".to_owned(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };
    insert_link(&transaction, &target, 0, &item.event_id, remote)?;
    record_conflict(
        &transaction,
        &target,
        &item.event_id,
        Some(remote),
        &remote.etag,
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn mark_reconnect_required(connection: &Connection, account_id: &str) -> Result<()> {
    crate::accounts::repository::update_status(connection, account_id, "revoked")
}

fn insert_event(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    content: &EventInput,
    remote: &RemoteEvent,
) -> Result<()> {
    let timestamp = now();
    transaction.execute(
        "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at,
         ends_at, location, description, recurrence, provider_data, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5),
         IIF(?4, NULL, ?6), ?7, ?8, ?9, ?10, COALESCE(?11, ?12), COALESCE(?13, ?12))",
        params![
            event_id,
            target.calendar_id,
            content.title,
            content.all_day,
            content.starts_at,
            content.ends_at,
            content.location,
            content.description,
            remote.recurrence,
            remote.payload,
            remote.created_at,
            timestamp,
            remote.updated_at
        ],
    )?;
    insert_link(transaction, target, generation, event_id, remote)
}

pub(super) fn update_event(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    content: &EventInput,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "UPDATE events SET title = ?2, all_day = ?3, start_date = IIF(?3, ?4, NULL),
         end_date = IIF(?3, ?5, NULL), starts_at = IIF(?3, NULL, ?4), ends_at = IIF(?3, NULL, ?5),
         location = ?6, description = ?7, recurrence = ?8, provider_data = ?9, deleted_at = NULL,
         updated_at = COALESCE(?10, ?11) WHERE id = ?1 AND calendar_id = ?12",
        params![
            event_id,
            content.title,
            content.all_day,
            content.starts_at,
            content.ends_at,
            content.location,
            content.description,
            remote.recurrence,
            remote.payload,
            remote.updated_at,
            now(),
            target.calendar_id
        ],
    )?;
    insert_link(transaction, target, generation, event_id, remote)
}

pub(super) fn insert_link(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    event_id: &str,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "INSERT INTO external_event_links (id, event_id, account_id, calendar_id,
         provider_event_id, etag, provider_payload, generation)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(account_id, calendar_id, provider_event_id) DO UPDATE SET
         etag = excluded.etag, provider_payload = excluded.provider_payload,
         generation = excluded.generation",
        params![
            Uuid::new_v4().to_string(),
            event_id,
            target.account_id,
            target.calendar_id,
            remote.provider_event_id,
            remote.etag,
            remote.payload,
            generation
        ],
    )?;
    Ok(())
}

fn update_link(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    generation: i64,
    remote: &RemoteEvent,
) -> Result<()> {
    transaction.execute(
        "UPDATE external_event_links SET etag = ?4, provider_payload = ?5, generation = ?6
         WHERE account_id = ?1 AND calendar_id = ?2 AND provider_event_id = ?3",
        params![
            target.account_id,
            target.calendar_id,
            remote.provider_event_id,
            remote.etag,
            remote.payload,
            generation
        ],
    )?;
    Ok(())
}

fn has_pending(connection: &Connection, target: &SyncTarget, event_id: &str) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2
             AND event_id = ?3 AND status IN ('pending', 'retry', 'processing', 'failed', 'conflict'))",
            params![target.account_id, target.calendar_id, event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn local_version(connection: &Connection, event_id: &str) -> Result<ConflictLocal> {
    connection
        .query_row(
            "SELECT title, all_day, COALESCE(start_date, starts_at), COALESCE(end_date, ends_at),
         location, description, deleted_at IS NOT NULL FROM events WHERE id = ?1",
            [event_id],
            |row| {
                Ok(ConflictLocal {
                    content: EventInput {
                        calendar_id: None,
                        title: row.get(0)?,
                        all_day: row.get(1)?,
                        starts_at: row.get(2)?,
                        ends_at: row.get(3)?,
                        location: row.get(4)?,
                        description: row.get(5)?,
                    },
                    deleted: row.get(6)?,
                })
            },
        )
        .map_err(Into::into)
}

fn has_unconfirmed_create(
    connection: &Connection,
    target: &SyncTarget,
    provider_event_id: &str,
) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2
             AND operation = 'create' AND replace(event_id, '-', '') = ?3)",
            params![
                target.account_id,
                target.calendar_id,
                provider_event_id.split('_').next()
            ],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn record_conflict(
    transaction: &rusqlite::Transaction<'_>,
    target: &SyncTarget,
    event_id: &str,
    remote: Option<&RemoteEvent>,
    etag: &Option<String>,
) -> Result<()> {
    let local = local_version(transaction, event_id)?;
    let local = serde_json::to_string(&local).map_err(|_| Error::Storage)?;
    let base: Option<String> = transaction
        .query_row(
            "SELECT base_etag FROM sync_outbox WHERE event_id = ?1 ORDER BY created_at LIMIT 1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    transaction.execute(
        "INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, base_value, local_value,
         remote_value, remote_etag, created_at, updated_at, revision)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10)
         ON CONFLICT(account_id, calendar_id, event_id) DO UPDATE SET
         base_value = excluded.base_value, local_value = excluded.local_value,
         remote_value = excluded.remote_value, remote_etag = excluded.remote_etag,
         resolution_status = 'open', resolution_event_id = NULL, revision = excluded.revision, updated_at = excluded.updated_at",
        params![Uuid::new_v4().to_string(), target.account_id, target.calendar_id, event_id, base,
            local, remote.map(|event| event.payload.as_str()), etag, now(), Uuid::new_v4().to_string()],
    )?;
    transaction.execute(
        "UPDATE sync_outbox SET status = 'conflict', updated_at = ?4
         WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3",
        params![target.account_id, target.calendar_id, event_id, now()],
    )?;
    Ok(())
}

pub(super) fn now() -> String {
    format_datetime(OffsetDateTime::now_utc())
}

fn format_datetime(value: OffsetDateTime) -> String {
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

pub fn retry_failed(connection: &mut Connection, account_id: &str) -> Result<()> {
    let transaction = connection.transaction()?;
    transaction.execute(
        "UPDATE sync_conflicts SET resolution_status = 'queued' WHERE account_id = ?1
         AND resolution_status = 'failed'",
        [account_id],
    )?;
    transaction.execute(
        "UPDATE sync_outbox SET status = 'pending', retry_after = NULL WHERE account_id = ?1
         AND status = 'failed'",
        [account_id],
    )?;
    transaction.commit()?;
    Ok(())
}
