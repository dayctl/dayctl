use super::fixtures::*;
use super::*;

#[test]
fn unauthorized_read_refreshes_once_before_requiring_reconnection() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use crate::accounts::{
        credentials::{CredentialError, CredentialStore},
        token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher},
    };

    struct Credentials;
    impl CredentialStore for Credentials {
        fn get(&self, _: &str) -> Result<String, CredentialError> {
            Ok("refresh".into())
        }
        fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
            Ok(())
        }
        fn remove(&self, _: &str) -> Result<(), CredentialError> {
            Ok(())
        }
    }
    struct Refresher(AtomicUsize);
    impl TokenRefresher for Refresher {
        fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
            let number = self.0.fetch_add(1, Ordering::SeqCst);
            Ok(TokenGrant {
                access_token: if number == 0 { "expired" } else { "fresh" }.into(),
                expires_in: std::time::Duration::from_secs(3600),
                refresh_token: None,
            })
        }
    }

    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        let expired = server.recv().unwrap();
        assert_eq!(
            expired
                .headers()
                .iter()
                .find(|header| header.field.equiv("authorization"))
                .unwrap()
                .value
                .as_str(),
            "Bearer expired"
        );
        expired
            .respond(Response::from_string("{}").with_status_code(401))
            .unwrap();
        let fresh = server.recv().unwrap();
        assert_eq!(
            fresh
                .headers()
                .iter()
                .find(|header| header.field.equiv("authorization"))
                .unwrap()
                .value
                .as_str(),
            "Bearer fresh"
        );
        fresh.respond(Response::from_string(
                r#"{"items":[{"id":"auth-recovered","etag":"v1","summary":"Recovered","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"auth-cursor"}"#,
            )).unwrap();
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(
        &database,
        "subject-auth",
        "auth@example.com",
        "calendar-auth",
    );
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let refresher = Arc::new(Refresher(AtomicUsize::new(0)));
    let tokens = Arc::new(GoogleTokenManager::new(
        Arc::new(Credentials),
        refresher.clone(),
    ));
    let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);
    let report = engine.sync_account(&account_id).unwrap();
    assert_eq!(report.outcome, super::SyncOutcome::Successful);
    assert_eq!(refresher.0.load(Ordering::SeqCst), 2);
    assert_eq!(
        database
            .with(crate::events::repository::list)
            .unwrap()
            .len(),
        1
    );
    worker.join().unwrap();
}
#[test]
fn temporarily_unavailable_credentials_are_recoverable_not_revoked() {
    use crate::accounts::{
        credentials::{CredentialError, CredentialStore},
        token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher},
    };

    struct Credentials;
    impl CredentialStore for Credentials {
        fn get(&self, _: &str) -> Result<String, CredentialError> {
            Err(CredentialError::Unavailable)
        }
        fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
            Ok(())
        }
        fn remove(&self, _: &str) -> Result<(), CredentialError> {
            Ok(())
        }
    }
    struct Refresher;
    impl TokenRefresher for Refresher {
        fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
            panic!("the unavailable credential store must not be refreshed")
        }
    }

    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(
        &database,
        "subject-transient-auth",
        "transient@example.com",
        "calendar-transient-auth",
    );
    let api = crate::providers::google::GoogleApi::new().unwrap();
    let tokens = Arc::new(GoogleTokenManager::new(
        Arc::new(Credentials),
        Arc::new(Refresher),
    ));
    let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);

    let report = engine.sync_account(&account_id).unwrap();

    assert_eq!(report.outcome, super::SyncOutcome::Failed);
    assert!(report.sqlite_committed);
    assert_eq!(report.statuses[0].error.as_deref(), Some("network_error"));
    let status: String = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT status FROM accounts WHERE id = ?1",
                    [&account_id],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(status, "connected");
}
