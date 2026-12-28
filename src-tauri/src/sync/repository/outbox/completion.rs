use super::super::{OutboxItem, RemoteEvent, SyncTarget, insert_link, now};
use crate::database::Result;
use crate::events::model::EventInput;
use rusqlite::{Connection, params};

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

    let mut local = super::super::local_version(&transaction, &item.event_id)?.content;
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
