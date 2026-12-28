use std::sync::Arc;

use super::*;
use crate::accounts::credentials::{CredentialError, CredentialStore};
use crate::accounts::token::{TokenFailure, TokenGrant, TokenManager, TokenRefresher};

struct Keychain;

impl CredentialStore for Keychain {
    fn get(&self, _: &str) -> Result<String, CredentialError> {
        Ok("refresh".to_owned())
    }
    fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
        Ok(())
    }
    fn remove(&self, _: &str) -> Result<(), CredentialError> {
        Ok(())
    }
}

struct Offline;

impl TokenRefresher for Offline {
    fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
        Err(TokenFailure::TemporarilyUnavailable)
    }
}

#[test]
fn a_move_waits_when_the_sign_in_cannot_be_renewed_for_now() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture.reply("GET", &format!("/calendars/from/events/{EVENT}"), 401, "{}");
    let tokens = TokenManager::new(Arc::new(Keychain), Arc::new(Offline));
    let engine = SyncEngine::with_api_and_tokens(
        Arc::clone(&fixture.database),
        fixture.api(),
        Arc::new(tokens),
    );
    engine
        .sync_account_with_credential(&fixture.account, "expired")
        .unwrap();

    assert!(writes(&fixture).is_empty());
    assert_eq!(fixture.count(FAILED), 0);
    assert_eq!(
        fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'retry'"),
        1
    );
}
