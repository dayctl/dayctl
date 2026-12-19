use super::super::super::repository::{self, EventChanges, OutboxItem};
use super::super::SyncEngine;
use super::super::{provider_error, provider_event_to_remote};
use crate::database::Result;
use crate::providers::{
    CalendarProvider, EventChange, ProviderCredential, ProviderError, ProviderEvent, SeriesChange,
    SeriesOperation, StoredMutationV1,
};

pub(super) struct DispatchOutput {
    pub(super) series: Option<SeriesChange>,
    pub(super) result: std::result::Result<Option<ProviderEvent>, ProviderError>,
    pub(super) revision: Option<String>,
}

impl SyncEngine {
    pub(super) fn dispatch_outbox_mutation(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        item: &OutboxItem,
        mutation: StoredMutationV1,
        changes: &mut EventChanges,
    ) -> Result<Option<DispatchOutput>> {
        if let StoredMutationV1::Move {
            destination_calendar_id,
            destination_provider_calendar_id,
        } = &mutation
        {
            self.dispatch_move(
                provider,
                credential,
                item,
                destination_calendar_id,
                destination_provider_calendar_id,
                changes,
            )?;
            return Ok(None);
        }
        let series = mutation.series().cloned();
        let mut revision = None;
        let result: std::result::Result<Option<ProviderEvent>, ProviderError> =
            match (item.operation.as_str(), mutation) {
                (
                    "create",
                    StoredMutationV1::Upsert {
                        event, recurrence, ..
                    },
                ) => {
                    let change = EventChange {
                        event,
                        changed: None,
                        recurrence,
                    };
                    let sent = self.first_sent(provider, item)?;
                    provider
                        .create_event(
                            credential,
                            &item.provider_calendar_id,
                            &change,
                            sent.as_ref(),
                            &item.event_id,
                        )
                        .map(Some)
                }
                (operation @ ("update" | "delete"), mutation) => {
                    let (change, delete_id) = match mutation {
                        StoredMutationV1::Upsert {
                            event,
                            changed,
                            recurrence,
                            ..
                        } if operation == "update" => {
                            let change = EventChange {
                                event,
                                changed,
                                recurrence,
                            };
                            (Some(change), None)
                        }
                        StoredMutationV1::Delete {
                            provider_event_id, ..
                        } if operation == "delete" => (None, provider_event_id),
                        _ => {
                            self.database.with(|connection| {
                                repository::fail_outbox(connection, item, "failed", None)
                            })?;
                            return Ok(None);
                        }
                    };
                    let Some(remote_id) =
                        item.provider_event_id.as_deref().or(delete_id.as_deref())
                    else {
                        self.database.with(|connection| {
                            repository::fail_outbox(connection, item, "failed", None)
                        })?;
                        return Ok(None);
                    };
                    let Some(etag) = item.base_etag.as_deref() else {
                        match provider.inspect_event(
                            credential,
                            &item.provider_calendar_id,
                            remote_id,
                        ) {
                            Ok(None) if change.is_none() => {
                                self.database.with(|connection| {
                                    repository::complete_outbox(connection, item, None)
                                })?;
                                changes.deleted += 1;
                            }
                            Ok(remote) => {
                                let remote = remote.as_ref().map(provider_event_to_remote);
                                self.database.with(|connection| {
                                    repository::record_outbox_conflict(
                                        connection,
                                        item,
                                        remote.as_ref(),
                                    )
                                })?;
                                changes.updated += 1;
                            }
                            Err(error) => {
                                self.database.with(|connection| {
                                    repository::fail_outbox(
                                        connection,
                                        item,
                                        "retry",
                                        error.retry_after,
                                    )
                                })?;
                                return Err(provider_error(error));
                            }
                        }
                        return Ok(None);
                    };
                    match (&series, change) {
                        (Some(series), change) => provider.change_series(
                            credential,
                            SeriesOperation {
                                progress: item.progress.as_deref(),
                                calendar_id: &item.provider_calendar_id,
                                instance_id: remote_id,
                                change: change.as_ref(),
                                series,
                                if_match: etag,
                                idempotency_key: &item.id,
                            },
                            &mut |progress| {
                                self.database
                                    .with(|connection| {
                                        repository::save_progress(connection, &item.id, progress)
                                    })
                                    .is_ok()
                            },
                        ),
                        (None, Some(change)) => provider
                            .update_event(
                                credential,
                                &item.provider_calendar_id,
                                remote_id,
                                &change,
                                etag,
                            )
                            .map(Some),
                        (None, None) => provider
                            .delete_event(credential, &item.provider_calendar_id, remote_id, etag)
                            .map(|next| {
                                revision = next;
                                None
                            }),
                    }
                }
                _ => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, item, "failed", None)
                    })?;
                    return Ok(None);
                }
            };
        Ok(Some(DispatchOutput {
            series,
            revision,
            result,
        }))
    }
}
