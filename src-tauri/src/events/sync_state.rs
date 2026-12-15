use std::collections::HashMap;

use rusqlite::Connection;
use serde::Serialize;

use crate::database::Result;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncState {
    Pending,
    Syncing,
    Failed,
    Conflict,
}

pub(super) fn all(connection: &Connection) -> Result<HashMap<String, SyncState>> {
    let mut statement = connection.prepare(
        "WITH queued AS (
           SELECT event_id, status, json_extract(mutation, '$.mutation.kind') AS kind,
             json_extract(mutation, '$.mutation.original_start') AS original,
             json_extract(mutation, '$.mutation.series.scope') AS scope
           FROM sync_outbox),
         instances AS (
           SELECT l.event_id, l.calendar_id,
             json_extract(l.provider_payload, '$.recurringEventId') AS master,
             unixepoch(COALESCE(json_extract(l.provider_payload, '$.originalStartTime.dateTime'),
               json_extract(l.provider_payload, '$.originalStartTime.date'))) AS original
           FROM external_event_links l
           WHERE json_extract(l.provider_payload, '$.recurringEventId') IS NOT NULL)
         SELECT IIF(kind = 'occurrence', event_id || '/' || original, event_id), status
         FROM queued
         UNION ALL
         SELECT theirs.event_id, queued.status FROM queued
         JOIN instances mine ON mine.event_id = queued.event_id
         JOIN instances theirs ON theirs.calendar_id = mine.calendar_id
           AND theirs.master = mine.master
         WHERE queued.scope = 'series'
           OR (queued.scope = 'following' AND theirs.original >= mine.original)",
    )?;
    let mut states = HashMap::new();
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (id, status) = row?;
        let state = match status.as_str() {
            "conflict" => SyncState::Conflict,
            "failed" => SyncState::Failed,
            "processing" => SyncState::Syncing,
            _ => SyncState::Pending,
        };
        let held = states.entry(id).or_insert(state);
        *held = state.max(*held);
    }
    Ok(states)
}
