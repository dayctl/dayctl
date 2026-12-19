use super::super::super::repository::{self, EventChanges, OutboxItem};
use super::super::SyncEngine;
use super::super::{provider_error, provider_event_to_remote};
use crate::database::Result;
use crate::providers::{
    CalendarProvider, ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent,
};

enum Verified {
    Movable,
    Moved(Box<ProviderEvent>),
    Diverged(Option<Box<ProviderEvent>>),
    Refused,
}

impl SyncEngine {
    pub(super) fn dispatch_move(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        item: &OutboxItem,
        destination_calendar_id: &str,
        destination_provider_calendar_id: &str,
        changes: &mut EventChanges,
    ) -> Result<()> {
        let Some(remote_id) = item.provider_event_id.as_deref() else {
            return self.fail_move(item, "failed", None);
        };
        let verified = self.verify_move(
            provider,
            credential,
            item,
            destination_calendar_id,
            destination_provider_calendar_id,
        )?;
        let moved = match verified {
            Ok(Verified::Movable) => provider.move_event(
                credential,
                &item.provider_calendar_id,
                remote_id,
                destination_provider_calendar_id,
            ),
            Ok(Verified::Moved(event)) => Ok(*event),
            Ok(Verified::Diverged(current)) => {
                let remote = current.as_deref().map(provider_event_to_remote);
                self.database.with(|connection| {
                    repository::record_outbox_conflict(connection, item, remote.as_ref())
                })?;
                changes.updated += 1;
                return Ok(());
            }
            Ok(Verified::Refused) => return self.fail_move(item, "failed", None),
            Err(error) => Err(error),
        };
        match moved {
            Ok(moved) => {
                let remote = provider_event_to_remote(&moved);
                let completed = self.database.with(|connection| {
                    repository::complete_move(connection, item, destination_calendar_id, &remote)
                })?;
                if completed {
                    changes.updated += 1;
                } else {
                    self.fail_move(item, "failed", None)?;
                }
            }
            Err(error) => {
                let retryable = matches!(
                    error.kind,
                    ProviderErrorKind::Network
                        | ProviderErrorKind::RateLimited
                        | ProviderErrorKind::Authentication
                );
                self.fail_move(
                    item,
                    if retryable { "retry" } else { "failed" },
                    error.retry_after,
                )?;
                if error.kind == ProviderErrorKind::Authentication {
                    return Err(provider_error(error));
                }
            }
        }
        Ok(())
    }

    fn verify_move(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        item: &OutboxItem,
        destination_calendar_id: &str,
        destination_provider_calendar_id: &str,
    ) -> Result<std::result::Result<Verified, ProviderError>> {
        let check = self
            .database
            .with(|connection| repository::check_move(connection, item, destination_calendar_id))?;
        let Some(remote_id) = item.provider_event_id.as_deref() else {
            return Ok(Ok(Verified::Refused));
        };
        let mut find = |calendar: &str| {
            provider
                .inspect_event(credential, calendar, remote_id)
                .map(|found| found.filter(|event| !event.deleted))
        };
        let (current, moved) = match find(&item.provider_calendar_id) {
            Ok(Some(event)) => (event, false),
            Ok(None) => match find(destination_provider_calendar_id) {
                Ok(Some(event)) => (event, true),
                Ok(None) => return Ok(Ok(Verified::Diverged(None))),
                Err(error) => return Ok(Err(error)),
            },
            Err(error) => return Ok(Err(error)),
        };
        let same = self.database.with(|connection| {
            repository::is_same_event(
                connection,
                &item.account_id,
                &item.event_id,
                &current.provider_payload,
            )
        })?;
        Ok(Ok(if !same || !check.destination_writable {
            Verified::Refused
        } else if check.would_overwrite(current.etag.as_deref()) {
            Verified::Diverged(Some(Box::new(current)))
        } else if moved {
            Verified::Moved(Box::new(current))
        } else {
            Verified::Movable
        }))
    }

    fn fail_move(
        &self,
        item: &OutboxItem,
        status: &str,
        retry_after: Option<std::time::Duration>,
    ) -> Result<()> {
        self.database
            .with(|connection| repository::fail_outbox(connection, item, status, retry_after))
    }
}
