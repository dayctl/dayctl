use super::super::super::repository::{self, EventChanges, OutboxItem};
use super::super::SyncEngine;
use super::super::{applied, provider_error, provider_event_to_remote, rebase};
use super::dispatch::DispatchOutput;
use crate::database::Result;
use crate::providers::{
    CalendarProvider, ProviderCredential, ProviderErrorKind, SyncReason, log_failure,
};

impl SyncEngine {
    pub(super) fn apply_outbox_result(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        item: &OutboxItem,
        dispatched: DispatchOutput,
        changes: &mut EventChanges,
    ) -> Result<()> {
        let DispatchOutput {
            series,
            revision,
            result,
        } = dispatched;
        if let Err(error) = &result {
            log_failure(
                &item.provider,
                "push_change",
                "mutation",
                &item.event_id,
                item.attempt_count + 1,
                *error,
            );
        }
        match result {
            Ok(remote) => {
                let mapped = remote.as_ref().map(provider_event_to_remote);
                let next = mapped
                    .as_ref()
                    .and_then(|event| event.etag.clone())
                    .or(revision);
                self.database.with(|connection| {
                    repository::advance_resource(connection, item, next.as_deref())?;
                    repository::complete_outbox(connection, item, mapped.as_ref())
                })?;
                match item.operation.as_str() {
                    "create" => changes.inserted += 1,
                    "delete" => changes.deleted += 1,
                    _ => changes.updated += 1,
                }
            }
            Err(error)
                if item.operation == "create" && error.reason == SyncReason::RemoteChanged =>
            {
                let remote_id = item.event_id.replace('-', "");
                let found = provider
                    .inspect_event(credential, &item.provider_calendar_id, &remote_id)
                    .map(|found| found.map(|event| provider_event_to_remote(&event)));
                match found {
                    Ok(Some(remote)) => {
                        self.database.with(|connection| {
                            repository::record_create_conflict(connection, item, &remote)
                        })?;
                        changes.updated += 1;
                    }
                    Ok(None) => self.database.with(|connection| {
                        repository::fail_outbox(connection, item, "failed", None)
                    })?,
                    Err(error) => {
                        self.database.with(|connection| {
                            repository::fail_outbox(connection, item, "retry", error.retry_after)
                        })?;
                        return Err(provider_error(error));
                    }
                }
            }

            Err(error)
                if item.operation != "create"
                    && (matches!(
                        error.kind,
                        ProviderErrorKind::Conflict | ProviderErrorKind::MissingResource
                    ) || (series.is_some()
                        && matches!(
                            error.reason,
                            SyncReason::UnsupportedRecurrence | SyncReason::SeriesHasExceptions
                        ))) =>
            {
                let inspected = match item.provider_event_id.as_deref() {
                    Some(remote_id) => match provider.inspect_event(
                        credential,
                        &item.provider_calendar_id,
                        remote_id,
                    ) {
                        Ok(remote) => remote.map(|event| provider_event_to_remote(&event)),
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
                    },
                    None => None,
                };

                if series.is_none() && applied(provider, item, inspected.as_ref())? {
                    self.database.with(|connection| {
                        repository::complete_outbox(connection, item, inspected.as_ref())
                    })?;
                    changes.updated += 1;
                } else if series.is_none()
                    && let Some(remote) = inspected.as_ref()
                    && rebase(provider, item, remote, &self.database)?
                {
                    changes.updated += 1;
                } else {
                    self.database.with(|connection| {
                        repository::record_outbox_conflict(connection, item, inspected.as_ref())
                    })?;
                    changes.updated += 1;
                }
            }
            Err(error)
                if matches!(
                    error.kind,
                    ProviderErrorKind::Permission
                        | ProviderErrorKind::MissingResource
                        | ProviderErrorKind::Rejected
                        | ProviderErrorKind::MalformedResponse
                ) =>
            {
                self.database
                    .with(|connection| repository::fail_outbox(connection, item, "failed", None))?;
            }
            Err(error) if error.kind == ProviderErrorKind::Authentication => {
                self.database.with(|connection| {
                    repository::fail_outbox(connection, item, "retry", error.retry_after)
                })?;
                return Err(provider_error(error));
            }
            Err(error) => {
                self.database.with(|connection| {
                    repository::fail_outbox(connection, item, "retry", error.retry_after)
                })?;
            }
        }
        Ok(())
    }
}
