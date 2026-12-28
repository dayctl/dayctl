mod completion;
pub use completion::finish_sync;
pub(super) use completion::retain_resource;

use super::conflicts::record_conflict;
use super::events::{has_pending, has_unconfirmed_create, insert_event, update_event, update_link};
use super::model::{EventChanges, RemoteEvent, SyncTarget};
use super::moves::{is_arriving_move, queued_move};
use super::now;
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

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
            if let Some((event_id, _current_etag)) = link
                && queued_move(&transaction, &event_id)?.is_none()
            {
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
            if target.provider.shares_resources() {
                retain_resource(&transaction, target, generation, &event.provider_event_id)?;
                continue;
            }
            return Err(Error::Invalid("The provider returned an invalid event."));
        };

        let Some((event_id, current_etag)) = link else {
            if has_unconfirmed_create(&transaction, target, &event)?
                || is_arriving_move(&transaction, target, &event)?
            {
                continue;
            }
            let event_id = Uuid::new_v4().to_string();
            insert_event(&transaction, target, generation, &event_id, content, &event)?;
            changes.inserted += 1;
            continue;
        };
        if has_pending(&transaction, target, &event_id)?
            && queued_move(&transaction, &event_id)? != Some(true)
        {
            let base_etag: Option<String> = transaction.query_row(
                "SELECT base_etag FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3 ORDER BY created_at LIMIT 1",
                params![target.account_id, target.calendar_id, event_id],
                |row| row.get(0),
            ).optional()?.flatten();
            if base_etag != event.etag
                && !(target.provider.merges_edits()
                    && has_reconcilable_mutation(&transaction, target, &event_id)?)
            {
                record_conflict(&transaction, target, &event_id, Some(&event), &event.etag)?;
                changes.updated += 1;
            }
        } else if current_etag != event.etag || !target.provider.versions_each_event() {
            update_event(&transaction, target, generation, &event_id, content, &event)?;
            changes.updated += 1;
        } else {
            update_link(&transaction, target, generation, &event)?;
        }
    }
    transaction.commit()?;
    Ok(changes)
}

pub(super) fn has_reconcilable_mutation(
    connection: &Connection,
    target: &SyncTarget,
    event_id: &str,
) -> Result<bool> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sync_outbox o
             WHERE o.account_id = ?1 AND o.calendar_id = ?2 AND o.event_id = ?3
             AND o.operation = 'update' AND o.status IN ('pending', 'retry')
             AND o.base_payload IS NOT NULL
             AND json_extract(o.mutation, '$.mutation.kind') = 'upsert'
             AND json_type(o.mutation, '$.mutation.changed') = 'array'
             AND json_extract(o.mutation, '$.mutation.recurrence') IS NULL
             AND json_extract(o.mutation, '$.mutation.series') IS NULL
             AND json_extract(o.base_payload, '$.recurrence') IS NULL)",
            params![target.account_id, target.calendar_id, event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}
