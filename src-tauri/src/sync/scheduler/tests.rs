use std::sync::{Arc, Mutex, atomic::AtomicBool, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use super::run_gate::{Refused, admit};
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

#[test]
fn manual_requests_wait_for_active_sync() {
    let gate = Arc::new(RunGate {
        lock: Mutex::new(()),
        pending: AtomicBool::new(false),
    });
    let active = gate.enter().unwrap();
    let (started_tx, started_rx) = mpsc::channel();
    let (done_tx, done_rx) = mpsc::channel();
    let worker_gate = Arc::clone(&gate);

    let worker = thread::spawn(move || {
        started_tx.send(()).unwrap();
        let _guard = worker_gate.enter_manual();
        done_tx.send(()).unwrap();
    });

    started_rx.recv_timeout(Duration::from_secs(1)).unwrap();
    assert!(done_rx.try_recv().is_err());

    drop(active);

    done_rx.recv_timeout(Duration::from_secs(1)).unwrap();
    worker.join().unwrap();

    assert!(!gate.take_pending());
}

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

#[test]
fn a_manual_recovery_runs_once_after_the_automatic_sync_it_overlaps() {
    let gates = gates();
    let automatic = admit(&gates.0, &gates.1, false).unwrap();
    assert_eq!(
        admit(&gates.0, &gates.1, false).err(),
        Some(Refused::Coalesced)
    );
    let (ran, recovery) = mpsc::channel();
    let shared = Arc::clone(&gates);
    let worker = thread::spawn(move || {
        let _admitted = admit(&shared.0, &shared.1, true).unwrap();
        ran.send("recovery").unwrap();
    });

    assert!(recovery.recv_timeout(Duration::from_millis(50)).is_err());
    drop(automatic);
    assert_eq!(
        recovery.recv_timeout(Duration::from_secs(1)),
        Ok("recovery")
    );
    worker.join().unwrap();
}

#[test]
fn a_paused_manual_recovery_is_refused_instead_of_becoming_a_generic_follow_up() {
    let gates = gates();
    gates.0.begin_install().unwrap();

    assert_eq!(admit(&gates.0, &gates.1, true).err(), Some(Refused::Paused));
    assert!(!gates.1.take_pending());
    assert_eq!(
        admit(&gates.0, &gates.1, false).err(),
        Some(Refused::Paused)
    );
    assert!(gates.1.take_pending());

    gates.0.finish_install();
    assert!(admit(&gates.0, &gates.1, true).is_ok());
}
