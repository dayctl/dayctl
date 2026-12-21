use std::sync::Mutex;
use std::time::Duration;

use super::acquire_account_lock;

#[test]
fn account_lock_contention_returns_busy_at_its_deadline() {
    let lock = Mutex::new(());
    let _held = lock.lock().unwrap();

    assert!(acquire_account_lock(&lock, Duration::ZERO, || false).is_err());
}

#[test]
fn an_available_account_lock_is_acquired() {
    let lock = Mutex::new(());

    assert!(acquire_account_lock(&lock, Duration::ZERO, || false).is_ok());
}
