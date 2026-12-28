use super::*;

#[test]
fn shutdown_reservation_is_idempotent_for_same_exit_mode() {
    let gates = gates();

    gates.0.reserve_shutdown(false).unwrap();
    gates.0.reserve_shutdown(false).unwrap();
    assert!(gates.0.reserve_shutdown(true).is_err());
    assert!(gates.0.enter().is_err());
}

#[test]
fn shutdown_blocks_new_activity() {
    let gates = gates();

    assert!(gates.0.reserve_shutdown(false).is_ok());
    assert!(gates.0.enter().is_err());
    assert!(gates.0.begin_install().is_err());
    assert!(gates.0.begin_exclusive().is_err());
}

#[test]
fn shutdown_is_refused_during_active_work() {
    let gates = gates();
    let active = gates.0.enter().unwrap();

    assert!(gates.0.reserve_shutdown(false).is_err());

    drop(active);

    assert!(gates.0.reserve_shutdown(false).is_ok());
}

#[test]
fn shutdown_is_refused_during_exclusive_activity() {
    let gates = gates();
    let exclusive = gates.0.begin_exclusive().unwrap();

    assert!(gates.0.reserve_shutdown(false).is_err());

    drop(exclusive);

    assert!(gates.0.reserve_shutdown(false).is_ok());
}
