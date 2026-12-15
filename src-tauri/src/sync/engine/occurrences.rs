use super::super::occurrences as occurrence_store;
use super::super::repository::{self, OutboxItem, SyncTarget};
use super::SyncEngine;
use super::{provider_error, provider_event_to_remote};
use crate::database::Result;
use crate::events::model::EventInput;
use crate::providers::{CalendarProvider, ProviderCredential, ProviderErrorKind};

pub(super) struct QueuedOccurrence {
    pub(super) original: String,
    pub(super) previous: EventInput,
    pub(super) change: Option<EventInput>,
}

impl SyncEngine {
    /// Whether the change now names the occurrence and waits to be sent.
    pub(super) fn convert_occurrence(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        item: &OutboxItem,
        queued: QueuedOccurrence,
    ) -> Result<bool> {
        let fail = |status, retry_after| {
            self.database
                .with(|connection| repository::fail_outbox(connection, item, status, retry_after))
        };
        let Some(series_id) = item.provider_event_id.as_deref() else {
            fail("failed", None)?;
            return Ok(false);
        };
        let found = provider.find_occurrence(
            credential,
            &item.provider_calendar_id,
            series_id,
            &queued.original,
        );
        match found.map(|found| found.map(|event| provider_event_to_remote(&event))) {
            Ok(Some(remote)) if !remote.deleted => {
                self.database.with(|connection| {
                    occurrence_store::convert(
                        connection,
                        target,
                        item,
                        &remote,
                        &queued.previous,
                        queued.change,
                    )
                })?;
                Ok(true)
            }
            // Deleting what is already gone is done; editing it is not possible.
            Ok(_) if queued.change.is_none() => {
                self.database
                    .with(|connection| occurrence_store::discard(connection, item))?;
                Ok(false)
            }
            Ok(_) => {
                fail("failed", None)?;
                Ok(false)
            }
            Err(error) => {
                fail("retry", error.retry_after)?;
                if error.kind == ProviderErrorKind::Authentication {
                    return Err(provider_error(error));
                }
                Ok(false)
            }
        }
    }
}
