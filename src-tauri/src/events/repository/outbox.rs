use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::format_timestamp;
use crate::database::{Error, Result};
use crate::providers::{DecodedMutation, StoredMutation, StoredMutationV1};

pub(super) fn enqueue_remote(
    transaction: &rusqlite::Transaction<'_>,
    event_id: &str,
    calendar_id: &str,
    operation: &str,
    mut mutation: StoredMutationV1,
    etag: Option<&str>,
) -> Result<()> {
    let account_id: Option<String> = transaction.query_row(
        "SELECT account_id FROM calendars WHERE id = ?1 AND source != 'local' AND access_level IN ('owner', 'writer')",
        [calendar_id], |row| row.get(0),
    ).optional()?.flatten();
    let Some(account_id) = account_id else {
        return Ok(());
    };
    mark_conflict_outdated(transaction, event_id)?;
    let timestamp = format_timestamp(OffsetDateTime::now_utc());

    if operation == "update"
        && mutation.series().is_none()
        && matches!(mutation, StoredMutationV1::Upsert { .. })
    {
        let queued: Option<(String, String, String)> = transaction
            .query_row(
                "SELECT id, operation, mutation FROM sync_outbox WHERE event_id = ?1
                 AND operation IN ('create', 'update') AND status IN ('pending', 'retry', 'failed')
                 AND json_extract(mutation, '$.mutation.series') IS NULL
                 AND json_extract(mutation, '$.mutation.kind') = 'upsert'
                 ORDER BY operation = 'create' DESC LIMIT 1",
                [event_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        if let Some((id, queued_operation, raw)) = queued {
            merge(&mut mutation, &raw, &queued_operation)?;
            let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
            transaction.execute(
                "UPDATE sync_outbox SET mutation = ?2, status = 'pending', retry_after = NULL,
                 updated_at = ?3 WHERE id = ?1",
                params![id, mutation, timestamp],
            )?;
            return Ok(());
        }
    }
    let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
    let base_payload: Option<String> = transaction
        .query_row(
            "SELECT provider_payload FROM external_event_links
         WHERE event_id = ?1
         AND account_id = ?2
         AND calendar_id = ?3
         AND etag = ?4",
            params![event_id, account_id, calendar_id, etag],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    transaction.execute(
        "INSERT INTO sync_outbox (
        id, account_id, calendar_id, event_id, operation,
        base_etag, mutation, status, created_at, updated_at, base_payload
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', ?8, ?8, ?9)",
        params![
            Uuid::new_v4().to_string(),
            account_id,
            calendar_id,
            event_id,
            operation,
            etag,
            mutation,
            timestamp,
            base_payload
        ],
    )?;
    Ok(())
}

fn merge(newer: &mut StoredMutationV1, queued: &str, operation: &str) -> Result<()> {
    let StoredMutationV1::Upsert {
        changed,
        recurrence,
        ..
    } = newer
    else {
        return Ok(());
    };
    let decoded = match StoredMutation::decode(queued).map_err(|_| Error::Storage)? {
        DecodedMutation::Versioned(mutation) => Some(*mutation),
        DecodedMutation::LegacyGoogle(_) => None,
    };
    let Some(StoredMutationV1::Upsert {
        changed: earlier,
        recurrence: queued_recurrence,
        ..
    }) = decoded
    else {
        *changed = None;
        return Ok(());
    };
    *recurrence = recurrence.take().or(queued_recurrence);
    match (changed.as_mut(), earlier) {
        (Some(changed), Some(earlier)) if operation == "update" => {
            for field in earlier {
                if !changed.contains(&field) {
                    changed.push(field);
                }
            }
        }
        _ => *changed = None,
    }
    Ok(())
}

pub(super) fn mark_conflict_outdated(connection: &Connection, event_id: &str) -> Result<()> {
    connection.execute(
        "UPDATE sync_conflicts SET revision = ?2 WHERE event_id = ?1",
        params![event_id, Uuid::new_v4().to_string()],
    )?;
    Ok(())
}
