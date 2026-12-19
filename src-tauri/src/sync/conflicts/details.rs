use rusqlite::{Connection, OptionalExtension};

use super::model::{
    ConflictDetails, ConflictEvent, ConflictKind, ConflictRecord, ConflictState, ConflictSummary,
};
use super::queue::{has_move, has_occurrence_changes, series_change};
use super::recurrence::{self, queued_recurrence};
use crate::database::{Error, Result};
use crate::providers::ProviderResolver;
use crate::sync::repository::{self, RemoteEvent};

pub(super) fn details(
    connection: &Connection,
    record: ConflictRecord,
    providers: &dyn ProviderResolver,
) -> Result<ConflictDetails> {
    let (email, calendar_name, state): (String, String, String) = connection.query_row(
        "SELECT a.email, c.name, f.resolution_status FROM sync_conflicts f
         JOIN accounts a ON a.id = f.account_id JOIN calendars c ON c.id = f.calendar_id WHERE f.id = ?1",
        [&record.id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let local = repository::local_version(connection, &record.event_id)?;
    let identity = repository::stored_account_identity(connection, &record.account_id)?;
    let provider = providers
        .resolve(&identity)
        .map_err(|_| Error::Invalid("Calendar provider is unavailable for this account."))?;
    let remote_mapped = record
        .remote_value
        .as_deref()
        .map(|raw| {
            let mapped = provider
                .decode_event_snapshot(raw)
                .map_err(|_| Error::Invalid("Calendar event data could not be inspected."))?;
            Ok::<_, Error>((mapped.event.map(ConflictEvent::from), mapped.deleted))
        })
        .transpose()?;
    let remote = remote_mapped.as_ref().and_then(|(event, _)| event.clone());
    let remote_deleted = remote_mapped.as_ref().is_none_or(|(_, deleted)| *deleted);
    let kind = match (local.deleted, remote_deleted) {
        (false, false) => ConflictKind::UpdatedOnBoth,
        (false, true) => ConflictKind::LocalUpdateRemoteDelete,
        (true, false) => ConflictKind::LocalDeleteRemoteUpdate,
        (true, true) => ConflictKind::DeletedOnBoth,
    };
    let writable = matches!(record.access_level.as_str(), "owner" | "writer")
        && matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        );
    let series = series_change(connection, &record)?;
    let following_scope_unsupported = series
        .as_ref()
        .is_some_and(|series| series.scope == crate::providers::SeriesScope::Following);
    let recurrence = queued_recurrence(connection, &record)?;
    let copy_would_drop_occurrences = has_occurrence_changes(connection, &record)?;
    let move_mutation = has_move(connection, &record)?;
    let move_destination = connection
        .query_row(
            "SELECT c.name FROM sync_outbox o JOIN calendars c
             ON c.id = json_extract(o.mutation, '$.mutation.destination_calendar_id')
             WHERE o.account_id = ?1 AND o.event_id = ?2
             AND json_extract(o.mutation, '$.mutation.kind') = 'move'
             ORDER BY o.created_at LIMIT 1",
            rusqlite::params![record.account_id, record.event_id],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    let recreates = remote_deleted
        && !local.deleted
        && (series.as_ref().is_some_and(|series| !series.partly_applied)
            || recurrence::is_existing_update(connection, &record)?);
    let remote_snapshot = record.remote_value.as_ref().and_then(|payload| {
        let deleted = remote_mapped.as_ref().is_none_or(|(_, deleted)| *deleted);
        (!deleted).then(|| RemoteEvent {
            provider_event_id: record.provider_event_id.clone().unwrap_or_default(),
            etag: record.remote_etag.clone(),
            payload: payload.clone(),
            recurrence: None,
            content: None,
            deleted,
            created_at: None,
            updated_at: None,
        })
    });
    let ambiguous_creation = recurrence::is_ambiguous_creation(connection, &record)?;
    let safe_ambiguous_creation = !ambiguous_creation
        || recurrence::can_keep_created_event(&record, remote_snapshot.as_ref());
    let remote_revision_known =
        remote_deleted || recurrence::usable_etag(record.remote_etag.as_deref());
    Ok(ConflictDetails {
        summary: ConflictSummary {
            id: record.id,
            revision: record.revision,
            account_id: record.account_id,
            account_email: email,
            calendar_id: record.calendar_id,
            calendar_name,
            title: local.content.title.clone(),
            kind,
            state: match state.as_str() {
                "queued" => ConflictState::Queued,
                "failed" => ConflictState::Failed,
                _ => ConflictState::Open,
            },
        },
        local: (!local.deleted).then(|| ConflictEvent::from(local.content)),
        remote,
        local_deleted: local.deleted,
        remote_deleted,
        can_keep_local: writable
            && !recreates
            && !following_scope_unsupported
            && safe_ambiguous_creation
            && remote_revision_known,
        can_use_google: matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        ),
        can_use_remote: matches!(
            record.account_status.as_str(),
            "connected" | "offline" | "attention"
        ) && remote_revision_known,
        can_keep_both: writable
            && !move_mutation
            && series.is_none()
            && recurrence.is_none()
            && !copy_would_drop_occurrences
            && !local.deleted
            && !remote_deleted
            && remote_revision_known,
        move_destination,
        series_scope: series.as_ref().map(|series| series.scope),
        partly_applied: series.as_ref().is_some_and(|series| series.partly_applied),
    })
}
