mod execution;
mod lifecycle;
mod run_gate;

#[cfg(test)]
mod tests;

use lifecycle::{LifecycleGate, LifecycleState};
use run_gate::RunGate;

use std::sync::{
    Arc, Condvar, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::config::CONFIG;
use super::{SyncEngine, SyncReport};
use crate::database::{Error, Result};

#[derive(Clone, Copy)]
enum Trigger {
    Startup,
    Focus,
    Poll,
    Manual,
    Mutation,
    AccountConnection,
    FollowUp,
}

impl Trigger {
    fn name(self) -> &'static str {
        match self {
            Self::Startup => "startup",
            Self::Focus => "focus",
            Self::Poll => "poll",
            Self::Manual => "manual",
            Self::Mutation => "mutation",
            Self::AccountConnection => "account_connection",
            Self::FollowUp => "follow_up",
        }
    }
}

pub struct SyncScheduler {
    engine: Arc<SyncEngine>,
    app: AppHandle,
    foreground: AtomicBool,
    stopping: AtomicBool,
    lifecycle: LifecycleGate,
    gate: RunGate,
    last_success: Mutex<Option<Instant>>,
}

impl SyncScheduler {
    pub fn new(engine: Arc<SyncEngine>, app: AppHandle) -> Arc<Self> {
        Arc::new(Self {
            engine,
            app,
            foreground: AtomicBool::new(true),
            stopping: AtomicBool::new(false),
            lifecycle: LifecycleGate {
                state: Mutex::new(LifecycleState::default()),
                changed: Condvar::new(),
            },
            gate: RunGate {
                lock: Mutex::new(()),
                pending: AtomicBool::new(false),
            },
            last_success: Mutex::new(None),
        })
    }

    pub fn start(self: &Arc<Self>) {
        let scheduler = Arc::clone(self);
        thread::spawn(move || {
            let _ = scheduler.sync_all(Trigger::Startup);
            let mut last_poll = Instant::now();
            while !scheduler.stopping.load(Ordering::SeqCst) {
                thread::sleep(CONFIG.tick);
                let interval = if scheduler.foreground.load(Ordering::SeqCst) {
                    CONFIG.foreground_poll
                } else {
                    CONFIG.background_poll
                };
                if last_poll.elapsed() >= interval {
                    let _ = scheduler.sync_all(Trigger::Poll);
                    last_poll = Instant::now();
                }
            }
        });
    }

    pub fn set_foreground(self: &Arc<Self>, foreground: bool) {
        self.foreground.store(foreground, Ordering::SeqCst);
        if foreground && self.is_stale(CONFIG.focus_stale) {
            self.spawn_all(Trigger::Focus);
        }
    }

    fn sync_all(self: &Arc<Self>, trigger: Trigger) -> Result<SyncReport> {
        self.run(trigger, || self.engine.sync_all_connected())
    }

    pub fn sync_account(self: &Arc<Self>, account_id: &str) -> Result<SyncReport> {
        self.run(Trigger::Manual, || {
            self.engine.retry_failed(account_id)?;
            self.engine.sync_account(account_id)
        })
    }

    pub fn sync_account_with_credential(
        self: &Arc<Self>,
        account_id: &str,
        token: &str,
    ) -> Result<SyncReport> {
        self.run(Trigger::AccountConnection, || {
            self.engine.sync_account_with_credential(account_id, token)
        })
    }

    pub fn discover_calendars_with_credential(
        &self,
        account_id: &str,
        credential: &str,
    ) -> Result<Vec<crate::providers::ProviderCalendar>> {
        self.with_activity(|| {
            self.engine
                .discover_calendars_with_credential(account_id, credential)
        })?
    }

    pub fn disconnect_account(self: &Arc<Self>, account_id: &str) -> Result<(bool, bool)> {
        self.with_exclusive_activity(|| self.engine.disconnect_account(account_id))?
    }

    pub fn account_status(&self, account_id: &str) -> Result<Vec<super::engine::SyncStatus>> {
        self.engine.account_status(account_id)
    }

    pub fn provider_info(&self) -> Vec<crate::providers::ProviderInfo> {
        self.engine.provider_info()
    }

    pub fn list_conflicts(
        &self,
        account_id: Option<&str>,
    ) -> Result<Vec<super::conflicts::ConflictDetails>> {
        self.engine.list_conflicts(account_id)
    }

    pub fn conflict(&self, conflict_id: &str) -> Result<super::conflicts::ConflictDetails> {
        self.engine.conflict(conflict_id)
    }

    pub fn resolve_conflict(
        self: &Arc<Self>,
        conflict_id: &str,
        revision: &str,
        resolution: super::conflicts::ConflictResolution,
    ) -> Result<super::engine::ConflictResolutionResult> {
        let result = self.with_sync_serialized(|| {
            self.engine
                .resolve_conflict(conflict_id, revision, resolution)
        })?;
        if result.changed {
            let _ = self.app.emit("dayctl://calendar-data-changed", ());
        }
        let _ = self.app.emit("dayctl://sync-status-changed", ());
        Ok(result)
    }

    fn with_sync_serialized<T>(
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

    pub fn begin_install(&self) -> Result<()> {
        self.lifecycle.begin_install()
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
        let guard = self.lifecycle.begin_exclusive()?;
        let result = operation();
        drop(guard);
        if self.gate.take_pending() && !self.stopping.load(Ordering::SeqCst) {
            self.spawn_all(Trigger::FollowUp);
        }
        Ok(result)
    }

    fn spawn_all(self: &Arc<Self>, trigger: Trigger) {
        let scheduler = Arc::clone(self);
        thread::spawn(move || {
            let _ = scheduler.sync_all(trigger);
        });
    }

    fn is_stale(&self, threshold: Duration) -> bool {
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

fn is_stale(last_success: Option<Instant>, now: Instant, threshold: Duration) -> bool {
    last_success.is_none_or(|instant| now.duration_since(instant) >= threshold)
}
