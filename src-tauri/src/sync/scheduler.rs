use crate::commands::app_info::IpcError;
use std::sync::{
    Arc, Condvar, Mutex, TryLockError,
    atomic::{AtomicBool, Ordering},
};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::config::CONFIG;
use super::{SyncEngine, SyncOutcome, SyncReport};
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

struct RunGate {
    lock: Mutex<()>,
    pending: AtomicBool,
}

#[derive(Default)]
struct LifecycleState {
    installing: bool,
    exclusive: bool,
    stopping: bool,
    active: usize,
}

struct LifecycleGate {
    state: Mutex<LifecycleState>,
    changed: Condvar,
}

impl LifecycleGate {
    fn enter(&self) -> std::result::Result<ActivityGuard<'_>, ()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.installing || state.exclusive || state.stopping {
            return Err(());
        }
        state.active += 1;
        Ok(ActivityGuard { gate: self })
    }

    fn begin_install(&self) -> Result<()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.stopping {
            return Err(Error::Invalid("Application shutdown has started."));
        }
        state.installing = true;
        while state.active > 0 {
            state = self
                .changed
                .wait(state)
                .unwrap_or_else(|error| error.into_inner());
        }
        Ok(())
    }

    fn begin_exclusive(&self) -> Result<ExclusiveGuard<'_>> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.installing || state.exclusive || state.stopping {
            return Err(Error::Invalid(
                "Account changes are temporarily unavailable.",
            ));
        }
        state.exclusive = true;
        state.active += 1;
        while state.active > 1 {
            state = self
                .changed
                .wait(state)
                .unwrap_or_else(|error| error.into_inner());
        }
        Ok(ExclusiveGuard { gate: self })
    }

    fn finish_install(&self) {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        state.installing = false;
        self.changed.notify_all();
    }

    fn stop(&self) {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        state.stopping = true;
        self.changed.notify_all();
        while state.active > 0 {
            state = self
                .changed
                .wait(state)
                .unwrap_or_else(|error| error.into_inner());
        }
    }
}

struct ActivityGuard<'a> {
    gate: &'a LifecycleGate,
}

struct ExclusiveGuard<'a> {
    gate: &'a LifecycleGate,
}

impl Drop for ExclusiveGuard<'_> {
    fn drop(&mut self) {
        let mut state = self
            .gate
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.active -= 1;
        state.exclusive = false;
        self.gate.changed.notify_all();
    }
}

impl Drop for ActivityGuard<'_> {
    fn drop(&mut self) {
        let mut state = self
            .gate
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.active -= 1;
        self.gate.changed.notify_all();
    }
}

impl RunGate {
    fn enter(&self) -> std::result::Result<std::sync::MutexGuard<'_, ()>, ()> {
        match self.lock.try_lock() {
            Ok(guard) => Ok(guard),
            Err(TryLockError::WouldBlock) => {
                self.pending.store(true, Ordering::SeqCst);
                Err(())
            }
            Err(TryLockError::Poisoned(error)) => Ok(error.into_inner()),
        }
    }

    fn take_pending(&self) -> bool {
        self.pending.swap(false, Ordering::SeqCst)
    }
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

    fn run(
        self: &Arc<Self>,
        trigger: Trigger,
        operation: impl FnOnce() -> Result<SyncReport>,
    ) -> Result<SyncReport> {
        let _activity = match self.lifecycle.enter() {
            Ok(guard) => guard,
            Err(()) => {
                if !self.stopping.load(Ordering::SeqCst) {
                    self.gate.pending.store(true, Ordering::SeqCst);
                }
                return Ok(super::engine::empty_report(SyncOutcome::Deferred));
            }
        };
        let guard = match self.gate.enter() {
            Ok(guard) => guard,
            Err(()) => return Ok(super::engine::empty_report(SyncOutcome::Coalesced)),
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
                return Err(Error::Storage);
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

    fn schedule_followup(self: &Arc<Self>) {
        if self.gate.take_pending() && !self.stopping.load(Ordering::SeqCst) {
            self.spawn_all(Trigger::FollowUp);
        }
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

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex, atomic::AtomicBool, mpsc};
    use std::thread;
    use std::time::{Duration, Instant};

    use super::{LifecycleGate, LifecycleState, RunGate, is_stale};

    #[test]
    fn focus_threshold_uses_the_last_success_not_the_last_attempt() {
        let now = Instant::now();
        assert!(is_stale(
            Some(now - Duration::from_secs(16)),
            now,
            Duration::from_secs(15)
        ));
        assert!(!is_stale(
            Some(now - Duration::from_secs(14)),
            now,
            Duration::from_secs(15)
        ));
    }

    #[test]
    fn overlapping_requests_coalesce_and_mark_a_follow_up_pass() {
        let gate = RunGate {
            lock: Mutex::new(()),
            pending: AtomicBool::new(false),
        };
        let active = gate.enter().unwrap();
        assert!(gate.enter().is_err());
        drop(active);
        assert!(gate.take_pending());
        assert!(!gate.take_pending());
    }

    #[test]
    fn installation_waits_for_active_work_and_blocks_new_work_until_released() {
        let lifecycle = Arc::new(LifecycleGate {
            state: Mutex::new(LifecycleState::default()),
            changed: std::sync::Condvar::new(),
        });
        let active = lifecycle.enter().unwrap();
        let (started, done) = mpsc::channel();
        let installing = Arc::clone(&lifecycle);
        let worker = thread::spawn(move || {
            installing.begin_install().unwrap();
            started.send(()).unwrap();
        });

        assert!(done.try_recv().is_err());
        drop(active);
        done.recv_timeout(Duration::from_secs(1)).unwrap();
        assert!(lifecycle.enter().is_err());
        lifecycle.finish_install();
        assert!(lifecycle.enter().is_ok());
        worker.join().unwrap();
    }
}
