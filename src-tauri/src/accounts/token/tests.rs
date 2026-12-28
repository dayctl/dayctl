use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

use super::client::refresh_failure;
use super::{TokenFailure, TokenGrant, TokenManager, TokenRefresher};
use crate::accounts::credentials::{CredentialError, CredentialStore};
use std::time::Duration;

struct FakeCredentials(Mutex<String>);
use std::sync::Mutex;

impl CredentialStore for FakeCredentials {
    fn get(&self, _: &str) -> Result<String, CredentialError> {
        Ok(self.0.lock().unwrap().clone())
    }
    fn save(&self, _: &str, token: &str) -> Result<(), CredentialError> {
        *self.0.lock().unwrap() = token.to_owned();
        Ok(())
    }
    fn remove(&self, _: &str) -> Result<(), CredentialError> {
        Ok(())
    }
}

struct FakeRefresher(AtomicUsize);
impl TokenRefresher for FakeRefresher {
    fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
        self.0.fetch_add(1, Ordering::SeqCst);
        thread::sleep(Duration::from_millis(20));
        Ok(TokenGrant {
            access_token: "access".to_owned(),
            expires_in: Duration::from_secs(3600),
            refresh_token: Some("rotated".to_owned()),
        })
    }
}

#[test]
fn concurrent_requests_share_one_refresh_and_persist_rotation() {
    let credentials = std::sync::Arc::new(FakeCredentials(Mutex::new("refresh".to_owned())));
    let refresher = std::sync::Arc::new(FakeRefresher(AtomicUsize::new(0)));
    let manager = std::sync::Arc::new(TokenManager::new(credentials.clone(), refresher.clone()));
    let threads: Vec<_> = (0..8)
        .map(|_| {
            let manager = manager.clone();
            thread::spawn(move || manager.access_token("subject").unwrap())
        })
        .collect();
    assert!(
        threads
            .into_iter()
            .all(|thread| thread.join().unwrap() == "access")
    );
    assert_eq!(refresher.0.load(Ordering::SeqCst), 1);
    assert_eq!(*credentials.0.lock().unwrap(), "rotated");
}

#[test]
fn a_rejected_credential_asks_for_reconnection_but_an_outage_does_not() {
    for code in [
        "invalid_grant",
        "invalid_client",
        "unauthorized_client",
        "invalid_request",
    ] {
        assert_eq!(
            refresh_failure(code),
            TokenFailure::ReconnectRequired,
            "{code}"
        );
    }
    for code in ["server_error", "temporarily_unavailable"] {
        assert_eq!(
            refresh_failure(code),
            TokenFailure::TemporarilyUnavailable,
            "{code}"
        );
    }
}
