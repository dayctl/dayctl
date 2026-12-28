use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use super::ConflictRecord;
use crate::database::{Error, Result};
use crate::providers::{
    DecodedMutation, NewRecurrence, ProviderId, StoredMutation, StoredMutationV1,
};
use crate::sync::repository::RemoteEvent;

pub(super) fn queued_recurrence(
    connection: &Connection,
    record: &ConflictRecord,
) -> Result<Option<NewRecurrence>> {
    let mut statement = connection.prepare(
        "SELECT mutation FROM sync_outbox
         WHERE account_id = ?1
           AND calendar_id = ?2
           AND event_id = ?3
         ORDER BY created_at DESC, rowid DESC",
    )?;

    let rows = statement.query_map(
        params![record.account_id, record.calendar_id, record.event_id],
        |row| row.get::<_, String>(0),
    )?;

    for row in rows {
        let raw = row?;
        let decoded = StoredMutation::decode(&raw).map_err(|_| Error::Storage)?;

        match decoded {
            DecodedMutation::Versioned(mutation) => match *mutation {
                StoredMutationV1::Occurrence { .. } | StoredMutationV1::Move { .. } => continue,
                StoredMutationV1::Upsert { recurrence, .. } => return Ok(recurrence),
                StoredMutationV1::Delete { .. } => return Ok(None),
            },
            DecodedMutation::LegacyGoogle(_) => return Ok(None),
        }
    }

    Ok(None)
}

pub(super) fn is_ambiguous_creation(
    connection: &Connection,
    record: &ConflictRecord,
) -> Result<bool> {
    let operation = outbox_operation(connection, record)?;
    Ok(operation.as_deref() == Some("create"))
}

pub(super) fn is_existing_update(connection: &Connection, record: &ConflictRecord) -> Result<bool> {
    let operation = outbox_operation(connection, record)?;
    Ok(operation.as_deref() == Some("update"))
}

fn outbox_operation(connection: &Connection, record: &ConflictRecord) -> Result<Option<String>> {
    if let Some(outbox_id) = record.outbox_id.as_deref() {
        return connection
            .query_row(
                "SELECT operation FROM sync_outbox WHERE id = ?1",
                [outbox_id],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(Into::into);
    }
    connection
        .query_row(
            "SELECT operation FROM sync_outbox
             WHERE account_id = ?1 AND calendar_id = ?2 AND event_id = ?3
             ORDER BY created_at DESC, rowid DESC LIMIT 1",
            rusqlite::params![record.account_id, record.calendar_id, record.event_id],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(Into::into)
}

pub(super) fn owns_created_event(record: &ConflictRecord, payload: &str) -> bool {
    let Ok(id) = Uuid::parse_str(&record.event_id) else {
        return false;
    };

    let expected_id = id.simple().to_string();

    match record.provider {
        ProviderId::Google => {
            crate::providers::google::owns_created_event_payload(payload, &expected_id)
        }
        ProviderId::Caldav | ProviderId::Outlook | ProviderId::Ics => false,
    }
}

pub(super) fn can_keep_created_event(
    record: &ConflictRecord,
    remote: Option<&RemoteEvent>,
) -> bool {
    remote.is_some_and(|remote| {
        !remote.deleted
            && usable_etag(remote.etag.as_deref())
            && record.provider_event_id.as_deref() == Some(remote.provider_event_id.as_str())
            && owns_created_event(record, &remote.payload)
    })
}

pub(super) fn usable_etag(etag: Option<&str>) -> bool {
    etag.is_some_and(|etag| !etag.trim().is_empty())
}
