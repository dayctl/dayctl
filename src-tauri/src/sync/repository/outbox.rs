use rusqlite::{Connection, params};
use std::time::Duration;
use time::OffsetDateTime;
use uuid::Uuid;

use super::{
    OutboxItem, RemoteEvent, SyncTarget, format_datetime, insert_link, now, record_conflict,
};
use crate::database::Result;
use crate::events::model::EventInput;

const HELD_BY_CONFLICT: &str = "EXISTS (SELECT 1 FROM sync_conflicts f
 WHERE f.account_id = o.account_id AND f.calendar_id = o.calendar_id AND f.event_id = o.event_id
 AND NOT (f.resolution_status = 'queued' AND f.resolution_event_id IS o.event_id)
 AND NOT (f.resolution_status = 'open'
   AND json_extract(o.mutation, '$.mutation.kind') = 'move'))";

const HELD_BY_CREATION: &str = "(json_extract(o.mutation, '$.mutation.kind') = 'occurrence'
 AND EXISTS (SELECT 1 FROM sync_outbox series WHERE series.event_id = o.event_id
 AND json_extract(series.mutation, '$.mutation.kind') = 'upsert'))";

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
         l.provider_event_id, o.operation, o.base_etag, o.mutation, o.attempt_count, o.base_payload FROM sync_outbox o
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
                    base_payload: row.get(11)?,
                })
            },
        )?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn release_conflicted_moves(connection: &mut Connection, account_id: &str) -> Result<()> {
    super::moves::release_conflicted_moves(connection, account_id)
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
            "UPDATE sync_outbox SET base_etag = ?3, base_payload = ?4
             WHERE event_id = ?1 AND base_etag IS ?2
             AND status IN ('pending', 'retry')",
            params![item.event_id, item.base_etag, remote.etag, remote.payload],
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

pub fn rebase_outbox(
    connection: &mut Connection,
    item: &OutboxItem,
    mutation: Option<&str>,
    original: &EventInput,
    merged: &EventInput,
    remote: &RemoteEvent,
) -> Result<bool> {
    let transaction = connection.transaction()?;
    let updated = if let Some(mutation) = mutation {
        transaction.execute(
            "UPDATE sync_outbox SET mutation = ?2, base_etag = ?3, base_payload = ?4,
             status = 'retry', retry_after = NULL, attempt_count = attempt_count + 1, updated_at = ?5
             WHERE id = ?1 AND status = 'processing' AND base_etag IS ?6 AND base_payload IS ?7",
            params![item.id, mutation, remote.etag, remote.payload, now(), item.base_etag, item.base_payload],
        )?
    } else {
        transaction.execute(
            "DELETE FROM sync_outbox WHERE id = ?1 AND status = 'processing'
             AND base_etag IS ?2 AND base_payload IS ?3",
            params![item.id, item.base_etag, item.base_payload],
        )?
    };
    if updated != 1 {
        return Ok(false);
    }

    let mut local = super::local_version(&transaction, &item.event_id)?.content;
    if local.title == original.title {
        local.title = merged.title.clone();
    }
    if local.description == original.description {
        local.description = merged.description.clone();
    }
    if local.location == original.location {
        local.location = merged.location.clone();
    }
    if (local.all_day, &local.starts_at, &local.ends_at)
        == (original.all_day, &original.starts_at, &original.ends_at)
    {
        local.all_day = merged.all_day;
        local.starts_at.clone_from(&merged.starts_at);
        local.ends_at.clone_from(&merged.ends_at);
    }
    transaction.execute(
        "UPDATE events SET title = ?2, all_day = ?3, start_date = IIF(?3, ?4, NULL),
         end_date = IIF(?3, ?5, NULL), starts_at = IIF(?3, NULL, ?4), ends_at = IIF(?3, NULL, ?5),
         location = ?6, description = ?7, updated_at = ?8 WHERE id = ?1 AND calendar_id = ?9",
        params![
            item.event_id,
            local.title,
            local.all_day,
            local.starts_at,
            local.ends_at,
            local.location,
            local.description,
            now(),
            item.calendar_id
        ],
    )?;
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
        &item.event_id,
        remote,
    )?;
    transaction.execute(
        "DELETE FROM sync_conflicts WHERE account_id = ?1 AND calendar_id = ?2
         AND event_id = ?3 AND resolution_status = 'open'",
        params![item.account_id, item.calendar_id, item.event_id],
    )?;
    transaction.commit()?;
    Ok(true)
}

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
             AND o.calendar_id = ?3
             AND o.status IN ('pending', 'retry') AND (o.retry_after IS NULL OR o.retry_after <= ?2)
             AND NOT {HELD_BY_CONFLICT}
             AND NOT EXISTS (SELECT 1 FROM sync_outbox earlier WHERE earlier.account_id = o.account_id
               AND earlier.calendar_id = o.calendar_id AND earlier.event_id = o.event_id
               AND earlier.status IN ('pending', 'retry', 'processing')
               AND (earlier.created_at, earlier.rowid) < (o.created_at, o.rowid))
             AND NOT {HELD_BY_SERIES} AND NOT {HELD_BY_CREATION}"
        ),
        params![item.id, now(), item.calendar_id],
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
        current.base_payload,
    ) = connection.query_row(
        "SELECT l.provider_event_id, o.base_etag, o.mutation, o.progress, o.base_payload
     FROM sync_outbox o
     LEFT JOIN external_event_links l ON l.event_id = o.event_id
     WHERE o.id = ?1",
        [&item.id],
        |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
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
