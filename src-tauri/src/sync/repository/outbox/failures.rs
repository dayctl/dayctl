use super::super::{
    OutboxItem, RemoteEvent, SyncTarget, format_datetime, insert_link, now, record_conflict,
};
use crate::database::Result;
use rusqlite::{Connection, params};
use std::time::Duration;
use time::OffsetDateTime;
use uuid::Uuid;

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

pub fn save_progress(connection: &Connection, outbox_id: &str, progress: &str) -> Result<()> {
    connection.execute(
        "UPDATE sync_outbox SET progress = ?2 WHERE id = ?1",
        params![outbox_id, progress],
    )?;
    Ok(())
}
