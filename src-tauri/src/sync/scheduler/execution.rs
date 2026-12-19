use super::run_gate::{Refused, admit};
use super::{SyncScheduler, Trigger};
use crate::commands::app_info::IpcError;
use crate::database::{Error, Result};
use crate::sync::{SyncOutcome, SyncReport};
use std::sync::{Arc, atomic::Ordering};
use std::time::Instant;
use tauri::Emitter;

impl SyncScheduler {
    pub(super) fn run(
        self: &Arc<Self>,
        trigger: Trigger,
        operation: impl FnOnce() -> Result<SyncReport>,
    ) -> Result<SyncReport> {
        let manual = matches!(trigger, Trigger::Manual);
        let (_activity, guard) = match admit(&self.lifecycle, &self.gate, manual) {
            Ok(admitted) => admitted,
            Err(Refused::Paused) if manual => {
                return Err(Error::Invalid(
                    "Synchronization is paused. Try Sync now again.",
                ));
            }
            Err(Refused::Paused) => {
                return Ok(crate::sync::engine::empty_report(SyncOutcome::Deferred));
            }
            Err(Refused::Coalesced) => {
                return Ok(crate::sync::engine::empty_report(SyncOutcome::Coalesced));
            }
        };
        let started = Instant::now();
        let result = operation();
        let report = match result {
            Ok(report) => report,
            Err(error) => {
                let status_delivered = self.app.emit("dayctl://sync-status-changed", ()).is_ok();
                eprintln!(
                    "[dayctl] sync trigger={} outcome=failed code={} duration_ms={} status_notification_delivered={}",
                    trigger.name(),
                    IpcError::from(&error).code,
                    started.elapsed().as_millis(),
                    status_delivered
                );
                drop(guard);
                self.schedule_followup();
                return Err(error);
            }
        };
        if matches!(
            report.outcome,
            SyncOutcome::Successful | SyncOutcome::PartiallySuccessful
        ) {
            *self
                .last_success
                .lock()
                .unwrap_or_else(|error| error.into_inner()) = Some(Instant::now());
        }
        let delivered = if report.changed {
            self.app.emit("dayctl://calendar-data-changed", ()).is_ok()
        } else {
            false
        };
        let status_delivered = self.app.emit("dayctl://sync-status-changed", ()).is_ok();
        eprintln!(
            "[dayctl] sync trigger={} outcome={:?} accounts={} calendars={} duration_ms={} inserted={} updated={} deleted={} full={} incremental={} sqlite_committed={} failures=[{}] data_notification_delivered={} status_notification_delivered={}",
            trigger.name(),
            report.outcome,
            report.accounts_processed,
            report.statuses.len(),
            started.elapsed().as_millis(),
            report.inserted,
            report.updated,
            report.deleted,
            report.full_syncs,
            report.incremental_syncs,
            report.sqlite_committed,
            report
                .failures
                .iter()
                .map(|failure| format!("{}:{}", failure.stage, failure.code))
                .collect::<Vec<_>>()
                .join(","),
            delivered,
            status_delivered
        );
        drop(guard);
        self.schedule_followup();
        Ok(report)
    }

    pub(super) fn schedule_followup(self: &Arc<Self>) {
        if self.gate.take_pending() && !self.stopping.load(Ordering::SeqCst) {
            self.spawn_all(Trigger::FollowUp);
        }
    }
}
