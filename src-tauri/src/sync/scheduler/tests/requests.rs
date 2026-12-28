use super::*;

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
fn cancelled_exclusive_wait_releases_its_reservation() {
    let lifecycle = Arc::new(LifecycleGate {
        state: Mutex::new(LifecycleState::default()),
        changed: std::sync::Condvar::new(),
    });
    let active = lifecycle.enter().unwrap();
    let cancelled = Arc::new(AtomicBool::new(false));
    let (started_tx, started_rx) = mpsc::channel();
    let worker_gate = Arc::clone(&lifecycle);
    let worker_cancelled = Arc::clone(&cancelled);
    let worker = thread::spawn(move || {
        started_tx.send(()).unwrap();
        worker_gate
            .begin_exclusive_with_cancel(|| {
                worker_cancelled.load(std::sync::atomic::Ordering::SeqCst)
            })
            .is_ok()
    });
    started_rx.recv_timeout(Duration::from_secs(1)).unwrap();
    cancelled.store(true, std::sync::atomic::Ordering::SeqCst);
    lifecycle.changed.notify_all();
    assert!(!worker.join().unwrap());
    drop(active);
    assert!(lifecycle.enter().is_ok());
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

#[test]
fn exclusive_timeout_releases_lifecycle_gate() {
    let gates = gates();
    let active = gates.0.enter().unwrap();

    let result = gates
        .0
        .begin_exclusive_with_timeout(Duration::from_millis(20));

    assert!(result.is_err());
    assert!(gates.0.enter().is_ok());

    drop(active);

    let exclusive = gates.0.begin_exclusive().unwrap();

    assert!(gates.0.enter().is_err());

    drop(exclusive);

    assert!(gates.0.enter().is_ok());
}
