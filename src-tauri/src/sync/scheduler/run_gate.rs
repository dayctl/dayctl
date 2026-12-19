use super::lifecycle::{ActivityGuard, LifecycleGate};
use std::sync::{
    Mutex, MutexGuard, TryLockError,
    atomic::{AtomicBool, Ordering},
};

pub(super) struct RunGate {
    pub(super) lock: Mutex<()>,
    pub(super) pending: AtomicBool,
}

impl RunGate {
    pub(super) fn enter(&self) -> std::result::Result<MutexGuard<'_, ()>, ()> {
        match self.lock.try_lock() {
            Ok(guard) => Ok(guard),
            Err(TryLockError::WouldBlock) => {
                self.pending.store(true, Ordering::SeqCst);
                Err(())
            }
            Err(TryLockError::Poisoned(error)) => Ok(error.into_inner()),
        }
    }

    pub(super) fn enter_manual(&self) -> MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(|error| error.into_inner())
    }

    fn acquire(&self, manual: bool) -> Option<MutexGuard<'_, ()>> {
        if manual {
            Some(self.enter_manual())
        } else {
            self.enter().ok()
        }
    }

    pub(super) fn take_pending(&self) -> bool {
        self.pending.swap(false, Ordering::SeqCst)
    }
}

#[derive(Debug, Eq, PartialEq)]
pub(super) enum Refused {
    Paused,
    Coalesced,
}

pub(super) fn admit<'a>(
    lifecycle: &'a LifecycleGate,
    gate: &'a RunGate,
    manual: bool,
) -> std::result::Result<(ActivityGuard<'a>, MutexGuard<'a, ()>), Refused> {
    let Ok(activity) = lifecycle.enter() else {
        if !manual {
            gate.pending.store(true, Ordering::SeqCst);
        }
        return Err(Refused::Paused);
    };
    let guard = gate.acquire(manual).ok_or(Refused::Coalesced)?;
    Ok((activity, guard))
}
