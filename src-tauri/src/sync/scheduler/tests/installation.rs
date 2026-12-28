use super::*;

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
fn installation_timeout_releases_lifecycle_gate() {
    let gates = gates();
    let active = gates.0.enter().unwrap();

    let result = gates
        .0
        .begin_install_with_timeout(Duration::from_millis(20));

    assert!(result.is_err());
    assert!(gates.0.enter().is_ok());

    drop(active);

    assert!(gates.0.begin_install().is_ok());
    gates.0.finish_install();

    assert!(gates.0.enter().is_ok());
}

#[test]
fn duplicate_installation_is_refused() {
    let gates = gates();

    gates.0.begin_install().unwrap();

    assert!(gates.0.begin_install().is_err());
    assert!(gates.0.enter().is_err());

    gates.0.finish_install();

    assert!(gates.0.enter().is_ok());
}

#[test]
fn installation_is_refused_during_exclusive_activity() {
    let gates = gates();
    let exclusive = gates.0.begin_exclusive().unwrap();

    assert!(gates.0.begin_install().is_err());

    drop(exclusive);

    gates.0.begin_install().unwrap();
    gates.0.finish_install();
}

#[test]
fn exclusive_activity_is_refused_during_installation() {
    let gates = gates();

    gates.0.begin_install().unwrap();

    assert!(gates.0.begin_exclusive().is_err());

    gates.0.finish_install();

    assert!(gates.0.begin_exclusive().is_ok());
}

#[test]
fn ordinary_shutdown_is_refused_during_installation() {
    let gates = gates();

    gates.0.begin_install().unwrap();

    assert!(gates.0.reserve_shutdown(false).is_err());

    gates.0.finish_install();

    assert!(gates.0.reserve_shutdown(false).is_ok());
}

#[test]
fn installation_can_request_shutdown() {
    let gates = gates();

    gates.0.begin_install().unwrap();

    assert!(gates.0.reserve_shutdown(true).is_ok());
    assert!(gates.0.enter().is_err());
}

#[test]
fn update_shutdown_requires_an_installation() {
    let gates = gates();

    assert!(gates.0.reserve_shutdown(true).is_err());
    assert!(gates.0.enter().is_ok());
}
