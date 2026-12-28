use super::*;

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

#[derive(Default)]
struct Refresher {
    rejected: AtomicBool,
}

impl TokenRefresher for Refresher {
    fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
        if self.rejected.load(Ordering::SeqCst) {
            return Err(TokenFailure::ReconnectRequired);
        }
        Ok(TokenGrant {
            access_token: "access".to_owned(),
            expires_in: std::time::Duration::from_secs(3600),
            refresh_token: None,
        })
    }
}

fn partly_split() -> (Fixture, SyncEngine, Arc<Refresher>) {
    let fixture = Fixture::new();
    series(&fixture);
    edit(
        &fixture,
        &fixture.linked("weekly_20261214"),
        "following",
        "Planning",
        9,
    );
    fixture.google.remote.lock().unwrap().interrupt = Some((1, false));
    fixture.sync();
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    let refresher = Arc::new(Refresher::default());
    let tokens = GoogleTokenManager::new(Arc::new(Keychain), refresher.clone());
    let api = GoogleApi::with_base_url(&fixture.google.base(), false).unwrap();
    let engine =
        SyncEngine::with_api_and_tokens(Arc::clone(&fixture.database), api, Arc::new(tokens));
    (fixture, engine, refresher)
}

#[test]
fn following_scope_stays_conflicted_after_authentication() {
    let (fixture, engine, _) = partly_split();
    let before = fixture.google.remote.lock().unwrap().events.clone();
    let writes = fixture.google.writes();

    engine.sync_account(&fixture.account).unwrap();

    assert_eq!(fixture.google.remote.lock().unwrap().events, before);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn a_split_waits_for_the_same_identity_to_reconnect() {
    let (fixture, engine, refresher) = partly_split();
    refresher.rejected.store(true, Ordering::SeqCst);
    let _ = engine.sync_account(&fixture.account);
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(
        fixture.count("SELECT count(*) FROM accounts WHERE status = 'revoked'"),
        1
    );

    let other = fixture
        .database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "other", "o@example.com", None)
        })
        .unwrap()
        .id;
    refresher.rejected.store(false, Ordering::SeqCst);
    let writes = fixture.google.writes();
    engine.sync_account(&other).unwrap();
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM sync_outbox o JOIN accounts a ON a.id = o.account_id
                       WHERE a.status = 'revoked'"
        ),
        1
    );

    fixture
        .database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)
        })
        .unwrap();
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    engine.sync_account(&fixture.account).unwrap();
    assert_eq!(fixture.count(CONFLICTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    assert_eq!(fixture.google.writes(), writes);
}
