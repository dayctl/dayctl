use rusqlite::{Connection, params};
use uuid::Uuid;

use super::repository::{self, OutboxItem, RemoteEvent, SyncTarget};
use crate::database::{Error, Result};
use crate::events::model::EventInput;
use crate::providers::{EventField, StoredMutation, StoredMutationV1};

const SUPERSEDED: &str = "\"superseded\"";

pub(super) fn convert(
    connection: &mut Connection,
    target: &SyncTarget,
    item: &OutboxItem,
    remote: &RemoteEvent,
    previous: &EventInput,
    change: Option<EventInput>,
) -> Result<()> {
    repository::persist_page(connection, target, target.generation, vec![remote.clone()])?;
    let transaction = connection.transaction()?;
    let event_id: String = transaction.query_row(
        "SELECT event_id FROM external_event_links
         WHERE account_id = ?1 AND calendar_id = ?2 AND provider_event_id = ?3",
        params![
            target.account_id,
            target.calendar_id,
            remote.provider_event_id
        ],
        |row| row.get(0),
    )?;
    let unchanged = remote
        .content
        .as_ref()
        .is_some_and(|current| same(current, previous));
    let etag = if unchanged {
        remote.etag.as_deref()
    } else {
        Some(SUPERSEDED)
    };
    let (operation, mutation) = match change {
        None => {
            transaction.execute(
                "UPDATE events SET deleted_at = ?2 WHERE id = ?1",
                params![event_id, repository::now()],
            )?;
            (
                "delete",
                StoredMutationV1::delete(Some(remote.provider_event_id.clone())),
            )
        }
        Some(event) => {
            transaction.execute(
                "UPDATE events SET title = ?2, start_date = IIF(all_day, ?3, NULL),
                 end_date = IIF(all_day, ?4, NULL), starts_at = IIF(all_day, NULL, ?3),
                 ends_at = IIF(all_day, NULL, ?4), location = ?5, description = ?6 WHERE id = ?1",
                params![
                    event_id,
                    event.title,
                    event.starts_at,
                    event.ends_at,
                    event.location,
                    event.description
                ],
            )?;
            let changed = [
                (EventField::Title, event.title != previous.title),
                (
                    EventField::Description,
                    event.description != previous.description,
                ),
                (EventField::Location, event.location != previous.location),
                (EventField::Time, !same_time(&event, previous)),
            ]
            .into_iter()
            .filter_map(|(field, differs)| differs.then_some(field))
            .collect();
            (
                "update",
                StoredMutationV1::Upsert {
                    event,
                    changed: Some(changed),
                    recurrence: None,
                    series: None,
                },
            )
        }
    };
    let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
    transaction.execute(
        "UPDATE sync_outbox SET id = ?2, event_id = ?3, operation = ?4, base_etag = ?5,
         mutation = ?6, status = 'pending', retry_after = NULL, attempt_count = 0, updated_at = ?7
         WHERE id = ?1",
        params![
            item.id,
            Uuid::new_v4().to_string(),
            event_id,
            operation,
            etag,
            mutation,
            repository::now()
        ],
    )?;
    release(&transaction, &item.event_id)?;
    transaction.commit()?;
    Ok(())
}

pub(super) fn discard(connection: &mut Connection, item: &OutboxItem) -> Result<()> {
    let transaction = connection.transaction()?;
    transaction.execute("DELETE FROM sync_outbox WHERE id = ?1", [&item.id])?;
    release(&transaction, &item.event_id)?;
    transaction.commit()?;
    Ok(())
}

fn release(connection: &Connection, series_event_id: &str) -> Result<()> {
    connection.execute(
        "DELETE FROM external_event_links WHERE event_id = ?1
         AND NOT EXISTS (SELECT 1 FROM sync_outbox WHERE event_id = ?1)",
        [series_event_id],
    )?;
    Ok(())
}

fn same(current: &EventInput, expected: &EventInput) -> bool {
    current.title == expected.title
        && current.description == expected.description
        && current.location == expected.location
        && same_time(current, expected)
}

fn same_time(left: &EventInput, right: &EventInput) -> bool {
    let instant = |text: &str| chrono::DateTime::parse_from_rfc3339(text).ok();
    let equal = |left: &str, right: &str| {
        left == right || matches!((instant(left), instant(right)), (Some(a), Some(b)) if a == b)
    };
    left.all_day == right.all_day
        && equal(&left.starts_at, &right.starts_at)
        && equal(&left.ends_at, &right.ends_at)
}
