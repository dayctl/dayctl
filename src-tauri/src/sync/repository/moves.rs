use rusqlite::{Connection, OptionalExtension, Transaction, params};

use super::{OutboxItem, RemoteEvent, SyncTarget, now, update_event};
use crate::database::Result;

const SAME_IDENTITY: &str = "json_type(l.provider_payload, '$.iCalUID') = 'text'
     AND length(json_extract(l.provider_payload, '$.iCalUID')) > 0
     AND json_extract(l.provider_payload, '$.iCalUID') = json_extract(?1, '$.iCalUID')";

pub struct MoveCheck {
    link_etag: Option<String>,
    queued_etag: Option<String>,
    has_edits: bool,
    pub destination_writable: bool,
}

impl MoveCheck {
    pub fn would_overwrite(&self, current: Option<&str>) -> bool {
        self.has_edits
            && current != self.link_etag.as_deref()
            && current != self.queued_etag.as_deref()
    }
}

pub fn check_move(
    connection: &Connection,
    item: &OutboxItem,
    destination_calendar_id: &str,
) -> Result<MoveCheck> {
    connection
        .query_row(
            "SELECT (SELECT etag FROM external_event_links WHERE event_id = ?1),
             EXISTS(SELECT 1 FROM sync_outbox WHERE event_id = ?1 AND id != ?2),
                EXISTS(SELECT 1 FROM calendars WHERE id = ?3
                AND account_id = ?4 AND source = 'google'
                AND sync_enabled = 1
                AND access_level IN ('owner', 'writer'))",
            params![
                item.event_id,
                item.id,
                destination_calendar_id,
                item.account_id
            ],
            |row| {
                Ok(MoveCheck {
                    link_etag: row.get(0)?,
                    queued_etag: item.base_etag.clone(),
                    has_edits: row.get(1)?,
                    destination_writable: row.get(2)?,
                })
            },
        )
        .map_err(Into::into)
}

pub fn is_same_event(
    connection: &Connection,
    account_id: &str,
    event_id: &str,
    payload: &str,
) -> Result<bool> {
    connection
        .query_row(
            &format!(
                "SELECT EXISTS(SELECT 1 FROM external_event_links l
                 WHERE l.event_id = ?2 AND l.account_id = ?3 AND {SAME_IDENTITY})"
            ),
            params![payload, event_id, account_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn queued_move(connection: &Connection, event_id: &str) -> Result<Option<bool>> {
    connection
        .query_row(
            "SELECT count(*) FILTER (WHERE json_extract(mutation, '$.mutation.kind') = 'move'),
             count(*) FROM sync_outbox WHERE event_id = ?1",
            [event_id],
            |row| {
                let (moves, queued): (i64, i64) = (row.get(0)?, row.get(1)?);
                Ok((moves > 0).then_some(moves == queued))
            },
        )
        .map_err(Into::into)
}

pub(super) fn is_arriving_move(
    connection: &Connection,
    target: &SyncTarget,
    remote: &RemoteEvent,
) -> Result<bool> {
    connection
        .query_row(
            &format!(
                "SELECT EXISTS(SELECT 1 FROM sync_outbox o
                 JOIN external_event_links l ON l.event_id = o.event_id
                 WHERE o.account_id = ?2 AND l.provider_event_id = ?3
                 AND json_extract(o.mutation, '$.mutation.destination_calendar_id') = ?4
                 AND {SAME_IDENTITY})"
            ),
            params![
                remote.payload,
                target.account_id,
                remote.provider_event_id,
                target.calendar_id
            ],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub fn complete_move(
    connection: &mut Connection,
    item: &OutboxItem,
    destination_calendar_id: &str,
    remote: &RemoteEvent,
) -> Result<bool> {
    let transaction = connection.transaction()?;
    let destination_writable: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM calendars WHERE id = ?1 AND account_id = ?2
         AND source = 'google' AND sync_enabled = 1 AND access_level IN ('owner', 'writer'))",
        params![destination_calendar_id, item.account_id],
        |row| row.get(0),
    )?;
    if !destination_writable {
        return Ok(false);
    }
    if !is_same_event(
        &transaction,
        &item.account_id,
        &item.event_id,
        &remote.payload,
    )? {
        return Ok(false);
    }
    discard_duplicate(&transaction, item, destination_calendar_id, remote)?;
    transaction.execute(
        "UPDATE events SET calendar_id = ?2 WHERE id = ?1",
        params![item.event_id, destination_calendar_id],
    )?;
    transaction.execute(
        "UPDATE external_event_links SET calendar_id = ?2, etag = ?3, provider_payload = ?4
         WHERE event_id = ?1",
        params![
            item.event_id,
            destination_calendar_id,
            remote.etag,
            remote.payload
        ],
    )?;
    transaction.execute("DELETE FROM sync_outbox WHERE id = ?1", [&item.id])?;
    transaction.execute(
        "DELETE FROM sync_conflicts WHERE account_id = ?1 AND calendar_id = ?2
         AND event_id = ?3 AND resolution_status = 'open'",
        params![item.account_id, item.calendar_id, item.event_id],
    )?;
    transaction.execute(
        "UPDATE sync_outbox SET calendar_id = ?2 WHERE event_id = ?1",
        params![item.event_id, destination_calendar_id],
    )?;
    transaction.execute(
        "DELETE FROM sync_conflicts WHERE event_id = ?1 AND resolution_status = 'queued'
         AND NOT EXISTS (SELECT 1 FROM sync_outbox WHERE event_id = ?1)",
        [&item.event_id],
    )?;
    transaction.execute(
        "UPDATE sync_conflicts SET calendar_id = ?2 WHERE event_id = ?1",
        params![item.event_id, destination_calendar_id],
    )?;
    let edits_queued: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE event_id = ?1)",
        [&item.event_id],
        |row| row.get(0),
    )?;
    if !edits_queued && let Some(content) = remote.content.as_ref() {
        let target = SyncTarget {
            account_id: item.account_id.clone(),
            calendar_id: destination_calendar_id.to_owned(),
            provider_calendar_id: String::new(),
            provider: item.provider.clone(),
            access_level: "writer".to_owned(),
            sync_token: None,
            generation: 0,
            retry_after: None,
        };
        update_event(&transaction, &target, 0, &item.event_id, content, remote)?;
    }
    transaction.commit()?;
    Ok(true)
}

fn discard_duplicate(
    transaction: &Transaction<'_>,
    item: &OutboxItem,
    destination_calendar_id: &str,
    remote: &RemoteEvent,
) -> Result<()> {
    let duplicate: Option<String> = transaction
        .query_row(
            &format!(
                "SELECT l.event_id FROM external_event_links l
                 WHERE l.account_id = ?2 AND l.calendar_id = ?3 AND l.provider_event_id = ?4
                 AND l.event_id != ?5 AND {SAME_IDENTITY}
                 AND NOT EXISTS (SELECT 1 FROM sync_outbox o WHERE o.event_id = l.event_id)"
            ),
            params![
                remote.payload,
                item.account_id,
                destination_calendar_id,
                remote.provider_event_id,
                item.event_id
            ],
            |row| row.get(0),
        )
        .optional()?;
    let Some(duplicate) = duplicate else {
        return Ok(());
    };
    transaction.execute(
        "DELETE FROM external_event_links WHERE event_id = ?1",
        [&duplicate],
    )?;
    transaction.execute(
        "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
        params![duplicate, now()],
    )?;
    Ok(())
}

pub(super) fn release_conflicted_moves(
    connection: &mut Connection,
    account_id: &str,
) -> Result<()> {
    connection.execute(
        "UPDATE sync_outbox SET status = 'pending', retry_after = NULL
         WHERE account_id = ?1 AND status = 'conflict'
         AND json_extract(mutation, '$.mutation.kind') = 'move'",
        [account_id],
    )?;
    Ok(())
}
