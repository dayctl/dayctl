use rusqlite::{Connection, OptionalExtension, params};
use uuid::Uuid;

use super::model::{ConflictRecord, ConflictResolution};
use super::queue::{
    delete_pending, has_move, has_occurrence_changes, queue_local, queue_resolution,
    requeue_series, series_change,
};
use super::recurrence::{self, queued_recurrence};
use crate::database::{Error, Result};
use crate::sync::repository::{self, RemoteEvent, SyncTarget};

pub(crate) fn apply(
    connection: &mut Connection,
    record: &ConflictRecord,
    revision: &str,
    resolution: ConflictResolution,
    remote: Option<&RemoteEvent>,
) -> Result<bool> {
    let transaction = connection.transaction()?;
    let current: Option<(String, String, String)> = transaction
        .query_row(
            "SELECT f.revision, e.updated_at, f.resolution_status FROM sync_conflicts f
         JOIN events e ON e.id = f.event_id WHERE f.id = ?1",
            [&record.id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?;
    let Some((current_revision, event_revision, state)) = current else {
        return Err(Error::NotFound);
    };
    if current_revision != revision || event_revision != record.event_updated_at {
        return Err(Error::Conflict);
    }
    if state == "queued" && !matches!(resolution, ConflictResolution::Retry) {
        return Err(Error::Busy);
    }

    let series = series_change(&transaction, record)?;
    let recurrence = queued_recurrence(&transaction, record)?;
    let local = repository::local_version(&transaction, &record.event_id)?;

    if matches!(resolution, ConflictResolution::KeepLocal)
        && series
            .as_ref()
            .is_some_and(|series| series.scope == crate::providers::SeriesScope::Following)
    {
        return Err(Error::Invalid(
            "Changing this and following Google events is temporarily unavailable.",
        ));
    }

    if matches!(resolution, ConflictResolution::KeepLocal)
        && !local.deleted
        && remote.is_none_or(|remote| remote.deleted)
        && recurrence::is_existing_update(&transaction, record)?
    {
        return Err(Error::Invalid(
            "This event was deleted remotely. Keeping the local version will not recreate it.",
        ));
    }

    if matches!(resolution, ConflictResolution::KeepLocal)
        && recurrence::is_ambiguous_creation(&transaction, record)?
        && !recurrence::can_keep_created_event(record, remote)
    {
        return Err(Error::Invalid(
            "The remote event is not verified as dayctl's creation. Refresh the conflict before retrying.",
        ));
    }

    if matches!(resolution, ConflictResolution::KeepBoth)
        && (has_move(&transaction, record)?
            || series.is_some()
            || recurrence.is_some()
            || has_occurrence_changes(&transaction, record)?)
    {
        return Err(Error::Invalid(
            "A recurring series cannot be kept as a single event copy.",
        ));
    }

    let writable = matches!(record.access_level.as_str(), "owner" | "writer");
    let remote = remote.filter(|event| !event.deleted);
    let target = SyncTarget {
        account_id: record.account_id.clone(),
        calendar_id: record.calendar_id.clone(),
        provider_calendar_id: record.provider_calendar_id.clone(),
        provider: record.provider.clone(),
        access_level: record.access_level.clone(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };

    let changed = match resolution {
        ConflictResolution::Retry => {
            if state != "failed" {
                return Err(Error::Conflict);
            }

            let retried = transaction.execute(
                "UPDATE sync_outbox SET status = 'pending', retry_after = NULL, updated_at = ?2
                 WHERE event_id = (SELECT resolution_event_id FROM sync_conflicts WHERE id = ?1)
                 AND account_id = ?3 AND calendar_id = ?4
                 AND status IN ('pending', 'retry', 'failed')",
                params![
                    record.id,
                    repository::now(),
                    record.account_id,
                    record.calendar_id
                ],
            )?;
            if retried == 0 {
                return Err(Error::Conflict);
            }
            transaction.execute(
                "UPDATE sync_conflicts SET resolution_status = 'queued', revision = ?2, updated_at = ?3 WHERE id = ?1",
                params![record.id, Uuid::new_v4().to_string(), repository::now()],
            )?;
            false
        }
        ConflictResolution::UseRemote => {
            if let Some(remote) = remote {
                let content = remote.content.as_ref().ok_or(Error::Conflict)?;
                repository::update_event(
                    &transaction,
                    &target,
                    0,
                    &record.event_id,
                    content,
                    remote,
                )?;
            } else {
                transaction.execute(
                    "UPDATE events SET deleted_at = COALESCE(deleted_at, ?2) WHERE id = ?1",
                    params![record.event_id, repository::now()],
                )?;
            }
            delete_pending(&transaction, record)?;
            transaction.execute("DELETE FROM sync_conflicts WHERE id = ?1", [&record.id])?;
            true
        }
        ConflictResolution::KeepLocal if series.is_some() => {
            if !writable {
                return Err(Error::Invalid("This calendar is read-only."));
            }
            if remote.is_none() && !local.deleted && !series.is_some_and(|it| it.partly_applied) {
                return Err(Error::Invalid(
                    "This series was deleted in Google and is not recreated.",
                ));
            }
            requeue_series(&transaction, record, remote)?;
            queue_resolution(&transaction, record, &record.event_id)?;
            false
        }
        ConflictResolution::KeepLocal => {
            if !writable {
                return Err(Error::Invalid("This calendar is read-only."));
            }
            if local.deleted && remote.is_none() {
                delete_pending(&transaction, record)?;
                transaction.execute("DELETE FROM sync_conflicts WHERE id = ?1", [&record.id])?;
                transaction.commit()?;
                return Ok(false);
            }
            queue_local(&transaction, record, &local, remote)?;
            queue_resolution(&transaction, record, &record.event_id)?;
            false
        }
        ConflictResolution::KeepBoth => {
            if !writable {
                return Err(Error::Invalid("This calendar is read-only."));
            }
            let Some(remote) = remote else {
                return Err(Error::Invalid(
                    "Keeping both requires two existing event versions.",
                ));
            };
            let content = remote.content.as_ref().ok_or(Error::Conflict)?;
            repository::update_event(&transaction, &target, 0, &record.event_id, content, remote)?;
            delete_pending(&transaction, record)?;
            let copy = crate::events::repository::create_copy(
                &transaction,
                &record.calendar_id,
                local.content,
            )?;
            queue_resolution(&transaction, record, &copy.id)?;
            true
        }
    };
    transaction.commit()?;
    Ok(changed)
}

pub(crate) fn refresh(
    connection: &mut Connection,
    record: &ConflictRecord,
    remote: Option<&RemoteEvent>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let target = SyncTarget {
        account_id: record.account_id.clone(),
        calendar_id: record.calendar_id.clone(),
        provider_calendar_id: record.provider_calendar_id.clone(),
        provider: record.provider.clone(),
        access_level: record.access_level.clone(),
        sync_token: None,
        generation: 0,
        retry_after: None,
    };
    let etag = remote.and_then(|event| event.etag.clone());
    repository::record_conflict(&transaction, &target, &record.event_id, remote, &etag)?;
    transaction.commit()?;
    Ok(())
}
