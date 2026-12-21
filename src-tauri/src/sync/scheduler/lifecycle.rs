use crate::database::{Error, Result};
use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::Duration;

const INSTALL_WAIT_TIMEOUT: Duration = Duration::from_secs(5);
const EXCLUSIVE_WAIT_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Default)]
pub(super) struct LifecycleState {
    installing: bool,
    exclusive: bool,
    stopping: bool,
    shutdown_after_update: Option<bool>,
    active: usize,
}

pub(super) struct LifecycleGate {
    pub(super) state: Mutex<LifecycleState>,
    pub(super) changed: Condvar,
}

impl LifecycleGate {
    pub(super) fn enter(&self) -> std::result::Result<ActivityGuard<'_>, ()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.installing || state.exclusive || state.stopping {
            return Err(());
        }
        state.active += 1;
        Ok(ActivityGuard { gate: self })
    }

    pub(super) fn begin_install(&self) -> Result<()> {
        self.begin_install_with_timeout(INSTALL_WAIT_TIMEOUT)
    }

    pub(super) fn begin_install_with_timeout(&self, timeout: Duration) -> Result<()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());

        if state.installing || state.exclusive || state.stopping {
            return Err(Error::Busy);
        }

        state.installing = true;

        state = self.wait_for_activity(state, 0, timeout, || false);

        if state.active > 0 || state.stopping {
            state.installing = false;
            self.changed.notify_all();

            return Err(Error::Invalid(
                "Synchronization is still running. Try updating again later.",
            ));
        }

        Ok(())
    }

    pub(super) fn begin_exclusive(&self) -> Result<ExclusiveGuard<'_>> {
        self.begin_exclusive_with_timeout(EXCLUSIVE_WAIT_TIMEOUT)
    }

    pub(super) fn begin_exclusive_with_timeout(
        &self,
        timeout: Duration,
    ) -> Result<ExclusiveGuard<'_>> {
        self.begin_exclusive_with_timeout_and_cancel(timeout, || false)
    }

    pub(super) fn begin_exclusive_with_cancel(
        &self,
        cancelled: impl Fn() -> bool,
    ) -> Result<ExclusiveGuard<'_>> {
        self.begin_exclusive_with_timeout_and_cancel(EXCLUSIVE_WAIT_TIMEOUT, cancelled)
    }

    fn begin_exclusive_with_timeout_and_cancel(
        &self,
        timeout: Duration,
        cancelled: impl Fn() -> bool,
    ) -> Result<ExclusiveGuard<'_>> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());

        if state.installing || state.exclusive || state.stopping {
            return Err(Error::Busy);
        }

        state.exclusive = true;
        state.active += 1;

        state = self.wait_for_activity(state, 1, timeout, &cancelled);

        if state.active > 1 || state.stopping || cancelled() {
            state.active -= 1;
            state.exclusive = false;
            self.changed.notify_all();

            return Err(if cancelled() {
                Error::Invalid("Account disconnection was cancelled.")
            } else {
                Error::Invalid("Synchronization is still running. Try again later.")
            });
        }

        Ok(ExclusiveGuard { gate: self })
    }

    fn wait_for_activity<'a>(
        &self,
        state: MutexGuard<'a, LifecycleState>,
        active_limit: usize,
        timeout: Duration,
        cancelled: impl Fn() -> bool,
    ) -> MutexGuard<'a, LifecycleState> {
        self.changed
            .wait_timeout_while(state, timeout, |state| {
                state.active > active_limit && !state.stopping && !cancelled()
            })
            .unwrap_or_else(|error| error.into_inner())
            .0
    }

    pub(super) fn finish_install(&self) {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        state.installing = false;
        self.changed.notify_all();
    }

    pub(super) fn reserve_shutdown(&self, after_update: bool) -> Result<()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());

        if state.stopping {
            return if state.shutdown_after_update == Some(after_update) {
                Ok(())
            } else {
                Err(Error::Busy)
            };
        }

        if state.exclusive || state.active > 0 || state.installing != after_update {
            return Err(Error::Busy);
        }

        state.stopping = true;
        state.shutdown_after_update = Some(after_update);
        self.changed.notify_all();

        Ok(())
    }

    pub(super) fn stop(&self) {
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

pub(super) struct ActivityGuard<'a> {
    gate: &'a LifecycleGate,
}

pub(super) struct ExclusiveGuard<'a> {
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
