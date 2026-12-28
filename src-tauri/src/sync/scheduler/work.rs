use std::sync::{Arc, atomic::Ordering};
use std::thread;
use std::time::{Duration, Instant};

use tauri::Emitter;

use super::{SyncScheduler, Trigger};
use crate::accounts::disconnect::{DisconnectOperation, DisconnectStage};
use crate::database::{Error, Result};

impl SyncScheduler {
    pub(super) fn with_sync_serialized<T>(
        self: &Arc<Self>,
        operation: impl FnOnce() -> Result<T>,
    ) -> Result<T> {
        let _activity = self
            .lifecycle
            .enter()
            .map_err(|_| Error::Invalid("Synchronization is paused for an application update."))?;
        let guard = self.gate.enter().map_err(|_| Error::Busy)?;
        let result = operation();
        drop(guard);
        self.schedule_followup();
        result
    }

    pub(crate) fn disconnect_account(
        self: &Arc<Self>,
        account_id: &str,
        operation: &DisconnectOperation,
        discard: Option<u32>,
    ) -> Result<(bool, bool)> {
        let started = Instant::now();
        self.emit_disconnect_stage(operation, DisconnectStage::WaitingForSynchronization);
        let guard = match self
            .lifecycle
            .begin_exclusive_with_cancel(|| operation.is_cancelled())
        {
            Ok(guard) => guard,
            Err(error) => {
                if operation.is_cancelled() {
                    self.emit_disconnect_cancelled(operation);
                } else {
                    self.emit_disconnect_stage(operation, DisconnectStage::Failed);
                }
                crate::accounts::disconnect_diagnostics::stage(
                    "lifecycle_lock",
                    started,
                    "timeout_or_busy",
                );
                self.schedule_followup();
                return Err(error);
            }
        };
        crate::accounts::disconnect_diagnostics::stage("lifecycle_lock", started, "ok");
        self.emit_disconnect_stage(operation, DisconnectStage::PreparingDisconnect);
        let result = self
            .engine
            .disconnect_account(account_id, operation, discard, |stage| {
                self.emit_disconnect_stage(operation, stage);
            });
        if result.is_ok() {
            self.emit_disconnect_stage(operation, DisconnectStage::Completed);
        } else if operation.is_cancelled() {
            self.emit_disconnect_cancelled(operation);
        } else {
            self.emit_disconnect_stage(operation, DisconnectStage::Failed);
        }
        drop(guard);
        self.schedule_followup();
        result
    }

    pub fn wake_disconnect_waiters(&self) {
        let _state = self
            .lifecycle
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        self.lifecycle.changed.notify_all();
    }

    fn emit_disconnect_stage(&self, operation: &DisconnectOperation, stage: DisconnectStage) {
        if operation.stage(stage) {
            self.emit_disconnect_progress(operation, stage);
        }
    }

    fn emit_disconnect_cancelled(&self, operation: &DisconnectOperation) {
        self.emit_disconnect_progress(operation, DisconnectStage::Cancelled);
    }

    fn emit_disconnect_progress(&self, operation: &DisconnectOperation, stage: DisconnectStage) {
        let _ = self.app.emit(
            "dayctl://account-disconnect-progress",
            serde_json::json!({"operationId": operation.id(), "stage": stage.as_str()}),
        );
    }

    pub fn notify_calendar_data_changed(&self) {
        let _ = self.app.emit("dayctl://calendar-data-changed", ());
        let _ = self.app.emit("dayctl://sync-status-changed", ());
    }

    pub fn schedule_all(self: &Arc<Self>) {
        self.spawn_all(Trigger::Mutation);
    }

    pub fn schedule_calendar(self: &Arc<Self>, calendar_id: String) {
        let scheduler = Arc::clone(self);
        thread::spawn(move || {
            let _ = scheduler.run(Trigger::Mutation, || {
                scheduler.engine.sync_calendar_id(&calendar_id)
            });
        });
    }

    pub fn shutdown(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        self.lifecycle.stop();
    }

    pub fn begin_install(self: &Arc<Self>) -> Result<()> {
        let result = self.lifecycle.begin_install();
        if result.is_err() {
            self.schedule_followup();
        }
        result
    }

    pub fn reserve_shutdown(&self, after_update: bool) -> Result<()> {
        self.lifecycle.reserve_shutdown(after_update)
    }

    pub fn finish_install(self: &Arc<Self>) {
        self.lifecycle.finish_install();
        if self.gate.take_pending() {
            self.spawn_all(Trigger::Poll);
        }
    }

    pub fn with_mutation<T>(&self, operation: impl FnOnce() -> Result<T>) -> Result<T> {
        self.with_activity(operation)?
    }

    pub fn with_activity<T>(&self, operation: impl FnOnce() -> T) -> Result<T> {
        let _guard = self.lifecycle.enter().map_err(|_| {
            Error::Invalid("Calendar changes are paused for an application update.")
        })?;
        Ok(operation())
    }

    pub fn with_exclusive_activity<T>(
        self: &Arc<Self>,
        operation: impl FnOnce() -> T,
    ) -> Result<T> {
        let guard = match self.lifecycle.begin_exclusive() {
            Ok(guard) => guard,
            Err(error) => {
                self.schedule_followup();
                return Err(error);
            }
        };
        let result = operation();
        drop(guard);
        self.schedule_followup();
        Ok(result)
    }

    pub(super) fn spawn_all(self: &Arc<Self>, trigger: Trigger) {
        let scheduler = Arc::clone(self);
        thread::spawn(move || {
            let _ = scheduler.sync_all(trigger);
        });
    }

    pub(super) fn is_stale(&self, threshold: Duration) -> bool {
        is_stale(
            *self
                .last_success
                .lock()
                .unwrap_or_else(|error| error.into_inner()),
            Instant::now(),
            threshold,
        )
    }
}

pub(super) fn is_stale(last_success: Option<Instant>, now: Instant, threshold: Duration) -> bool {
    last_success.is_none_or(|instant| now.duration_since(instant) >= threshold)
}
