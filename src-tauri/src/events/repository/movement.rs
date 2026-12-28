use rusqlite::{Connection, OptionalExtension, Transaction, params};

use super::outbox::enqueue_remote;
use crate::database::{Error, Result};
use crate::providers::{ProviderId, StoredMutationV1};

pub(super) enum Movement {
    Stay,
    Local,
    Queued,
    Remote { destination: (String, String) },
}

pub(super) fn movement(
    connection: &Connection,
    id: &str,
    from: &str,
    to: &str,
    series: bool,
) -> Result<Movement> {
    if from == to {
        return Ok(Movement::Stay);
    }
    let describe = |calendar: &str| -> Result<(String, Option<String>, Option<String>, bool)> {
        Ok(connection.query_row(
            "SELECT source, account_id, provider_calendar_id, access_level IN ('owner', 'writer')
             FROM calendars WHERE id = ?1",
            [calendar],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )?)
    };
    let (source, source_account, _, _) = describe(from)?;
    let (target, target_account, target_provider_id, writable) = describe(to)?;
    if source == "local" && target == "local" {
        return Ok(Movement::Local);
    }
    let refused = Error::Invalid("Couldn't move this event to that calendar.");
    let movable = source
        .parse::<ProviderId>()
        .is_ok_and(|provider| provider.capabilities().move_events);
    if !movable || source != target || source_account != target_account || series {
        return Err(refused);
    }
    if !writable {
        return Err(Error::Invalid("This calendar is read-only."));
    }
    let queued: Option<(String, String)> = connection
        .query_row(
            "SELECT status, json_extract(mutation, '$.mutation.destination_calendar_id')
             FROM sync_outbox WHERE event_id = ?1
             AND json_extract(mutation, '$.mutation.kind') = 'move'",
            [id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    match queued {
        Some((status, destination)) if status != "failed" => {
            return if destination == to {
                Ok(Movement::Queued)
            } else {
                Err(Error::Invalid("Calendar change pending."))
            };
        }
        _ => {}
    }
    let movable: Option<bool> = connection
        .query_row(
            "SELECT json_extract(provider_payload, '$.recurringEventId') IS NULL
                AND json_extract(provider_payload, '$.recurrence') IS NULL
                AND json_extract(provider_payload, '$.attendees') IS NULL
                AND COALESCE(json_extract(provider_payload, '$.eventType'), 'default') = 'default'
                AND NOT EXISTS (SELECT 1 FROM sync_outbox
                    WHERE event_id = ?1 AND operation = 'create')
             FROM external_event_links WHERE event_id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?;
    match (movable, target_provider_id) {
        (Some(true), Some(provider_id)) => Ok(Movement::Remote {
            destination: (to.to_owned(), provider_id),
        }),
        _ => Err(refused),
    }
}

pub(super) fn enqueue_move(
    transaction: &Transaction<'_>,
    event_id: &str,
    calendar_id: &str,
    destination: &(String, String),
    etag: Option<&str>,
) -> Result<()> {
    transaction.execute(
        "DELETE FROM sync_outbox WHERE event_id = ?1
         AND json_extract(mutation, '$.mutation.kind') = 'move'",
        params![event_id],
    )?;
    enqueue_remote(
        transaction,
        event_id,
        calendar_id,
        "update",
        StoredMutationV1::Move {
            destination_calendar_id: destination.0.clone(),
            destination_provider_calendar_id: destination.1.clone(),
        },
        etag,
    )
}
