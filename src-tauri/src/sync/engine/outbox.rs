mod dispatch;
mod movement;
mod results;

use super::SyncEngine;
use super::occurrences::QueuedOccurrence;
use super::provider_error;
use crate::database::Result;
use crate::providers::{CalendarProvider, EventChange, ProviderCredential, StoredMutationV1};

use super::super::repository::{self, EventChanges, OutboxItem, SyncTarget};

impl SyncEngine {
    pub(super) fn process_outbox(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        changes: &mut EventChanges,
    ) -> Result<()> {
        if !matches!(target.access_level.as_str(), "owner" | "writer") {
            return Ok(());
        }
        self.database.with(|connection| {
            repository::release_conflicted_moves(connection, &target.account_id)
        })?;
        let items = self
            .database
            .with(|connection| repository::pending_outbox(connection, target))?;
        let mut converted = false;
        for item in items {
            let Some(item) = self
                .database
                .with(|connection| repository::claim_outbox(connection, &item))?
            else {
                continue;
            };
            let mutation = match provider.decode_mutation(&item.mutation) {
                Ok(mutation) => mutation,
                Err(error) => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "failed", None)
                    })?;
                    return Err(provider_error(error));
                }
            };
            if let StoredMutationV1::Occurrence {
                original,
                previous,
                change,
                ..
            } = mutation
            {
                let queued = QueuedOccurrence {
                    original,
                    previous,
                    change,
                };
                converted |=
                    self.convert_occurrence(provider, credential, target, &item, queued)?;
                continue;
            }
            let Some(dispatched) =
                self.dispatch_outbox_mutation(provider, credential, &item, mutation, changes)?
            else {
                continue;
            };
            self.apply_outbox_result(provider, credential, &item, dispatched, changes)?;
        }
        // Converted changes are ordinary ones now and can be sent in this pass.
        if converted {
            return self.process_outbox(provider, credential, target, changes);
        }
        Ok(())
    }

    fn first_sent(
        &self,
        provider: &dyn CalendarProvider,
        item: &OutboxItem,
    ) -> Result<Option<EventChange>> {
        let Some(sent) = item.progress.as_deref() else {
            self.database.with(|connection| {
                repository::save_progress(connection, &item.id, &item.mutation)
            })?;
            return Ok(None);
        };
        let mutation = provider.decode_mutation(sent).map_err(provider_error)?;
        Ok(match mutation {
            StoredMutationV1::Upsert {
                event, recurrence, ..
            } => Some(EventChange {
                event,
                changed: None,
                recurrence,
            }),
            StoredMutationV1::Delete { .. }
            | StoredMutationV1::Occurrence { .. }
            | StoredMutationV1::Move { .. } => None,
        })
    }
}
