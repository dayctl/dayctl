use super::fixtures::*;
use super::*;

#[test]
fn forbidden_calendar_does_not_block_healthy_calendars() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        for _ in 0..2 {
            let request = server.recv().unwrap();
            if request.url().contains("calendar-bad") {
                request
                    .respond(
                        Response::from_string(r#"{"error":{"errors":[{"reason":"forbidden"}]}}"#)
                            .with_status_code(403),
                    )
                    .unwrap();
            } else {
                request.respond(Response::from_string(
                        r#"{"items":[{"id":"healthy","etag":"h1","summary":"Healthy","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"healthy-cursor"}"#,
                    )).unwrap();
            }
        }
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "subject-two-calendars",
                "two@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                ["calendar-bad", "calendar-good"]
                    .into_iter()
                    .map(|id| crate::calendars::model::ExternalCalendar {
                        rename_scope: None,
                        provider_calendar_id: id.to_owned(),
                        name: id.to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    })
                    .collect(),
            )
        })
        .unwrap();
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    let report = engine
        .sync_account_with_credential(&account.id, "test-token")
        .unwrap();
    assert_eq!(
        report.outcome,
        super::SyncOutcome::PartiallySuccessful,
        "{report:?}"
    );
    assert_eq!(report.successful_calendars, 1);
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
fn one_failed_account_does_not_block_other_accounts() {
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
    struct Refresher;
    impl TokenRefresher for Refresher {
        fn refresh(&self, _: &str) -> Result<crate::accounts::token::TokenGrant, TokenFailure> {
            Ok(TokenGrant {
                access_token: "test-token".into(),
                expires_in: std::time::Duration::from_secs(3600),
                refresh_token: None,
            })
        }
    }

    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        for _ in 0..2 {
            let request = server.recv().unwrap();
            if request.url().contains("calendar-first") {
                request
                    .respond(Response::from_string("{} ").with_status_code(403))
                    .unwrap();
            } else {
                request.respond(Response::from_string(
                        r#"{"items":[{"id":"other-account-event","etag":"v1","summary":"Other account","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"other-cursor"}"#,
                    )).unwrap();
            }
        }
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    add_google_calendar(
        &database,
        "subject-first",
        "first@example.com",
        "calendar-first",
    );
    add_google_calendar(
        &database,
        "subject-second",
        "second@example.com",
        "calendar-second",
    );
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let tokens = Arc::new(GoogleTokenManager::new(
        Arc::new(Credentials),
        Arc::new(Refresher),
    ));
    let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);
    let report = engine.sync_all_connected().unwrap();
    assert_eq!(
        report.outcome,
        super::SyncOutcome::PartiallySuccessful,
        "{report:?}"
    );
    assert_eq!(report.successful_calendars, 1);
    assert_eq!(
        database
            .with(crate::events::repository::list)
            .unwrap()
            .len(),
        1
    );
    worker.join().unwrap();
}
