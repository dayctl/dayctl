use crate::database::{Error, Result};
use std::sync::{Condvar, Mutex};

#[derive(Default)]
pub(super) struct LifecycleState {
    installing: bool,
    exclusive: bool,
    stopping: bool,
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

    pub(super) fn begin_exclusive(&self) -> Result<ExclusiveGuard<'_>> {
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

    pub(super) fn finish_install(&self) {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        state.installing = false;
        self.changed.notify_all();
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
