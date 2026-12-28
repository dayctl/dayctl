mod installation;
mod requests;
mod shutdown;

use std::sync::{Arc, Mutex, atomic::AtomicBool, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use super::run_gate::{Refused, admit};
use super::work::is_stale;
use super::{LifecycleGate, LifecycleState, RunGate};

fn gates() -> Arc<(LifecycleGate, RunGate)> {
    Arc::new((
        LifecycleGate {
            state: Mutex::new(LifecycleState::default()),
            changed: std::sync::Condvar::new(),
        },
        RunGate {
            lock: Mutex::new(()),
            pending: AtomicBool::new(false),
        },
    ))
}
