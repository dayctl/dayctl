use super::fixtures::*;
use super::*;

#[test]
fn malformed_event_does_not_delete_cached_event_or_advance_cursor() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        let first = server.recv().unwrap();
        first.respond(Response::from_string(
                r#"{"items":[{"id":"kept","etag":"v1","summary":"Cached","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v1"}"#,
            )).unwrap();
        let next = server.recv().unwrap();
        assert!(next.url().contains("syncToken=cursor-v1"));
        next.respond(Response::from_string(
                r#"{"items":[{"id":"kept","etag":"v2","summary":"Malformed"}],"nextSyncToken":"cursor-v2"}"#,
            )).unwrap();
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(
        &database,
        "subject-malformed",
        "malformed@example.com",
        "calendar-malformed",
    );
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    engine
        .sync_account_with_credential(&account_id, "test-token")
        .unwrap();
    let last_success: String = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT last_success_at FROM calendar_sync_state",
                    [],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    let failed = engine
        .sync_account_with_credential(&account_id, "test-token")
        .unwrap();
    assert_eq!(failed.outcome, super::SyncOutcome::Failed);
    let events = database.with(crate::events::repository::list).unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].content.title, "Cached");
    let cursor: String = database
        .with(|connection| {
            connection
                .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                    row.get(0)
                })
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(cursor, "cursor-v1");
    let after_failure: String = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT last_success_at FROM calendar_sync_state",
                    [],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(after_failure, last_success);
    worker.join().unwrap();
}
#[test]
fn expired_cursor_rebuilds_calendar_without_replacing_local_identity() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        let initial = server.recv().unwrap();
        assert!(!initial.url().contains("syncToken="));
        initial.respond(Response::from_string(
                r#"{"items":[{"id":"stable-remote","etag":"v1","summary":"Before rebuild","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v1"}"#,
            )).unwrap();
        let expired = server.recv().unwrap();
        assert!(expired.url().contains("syncToken=cursor-v1"));
        expired
            .respond(Response::from_string("{}").with_status_code(410))
            .unwrap();
        let rebuild = server.recv().unwrap();
        assert!(!rebuild.url().contains("syncToken="));
        rebuild.respond(Response::from_string(
                r#"{"items":[{"id":"stable-remote","etag":"v2","summary":"After rebuild","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v2"}"#,
            )).unwrap();
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(
        &database,
        "subject-expired-cursor",
        "cursor@example.com",
        "calendar-expired-cursor",
    );
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    engine
        .sync_account_with_credential(&account_id, "test-token")
        .unwrap();
    let event_id = database
        .with(|connection| {
            connection
                .query_row("SELECT id FROM events", [], |row| row.get::<_, String>(0))
                .map_err(Into::into)
        })
        .unwrap();

    let report = engine
        .sync_account_with_credential(&account_id, "test-token")
        .unwrap();

    assert_eq!(report.outcome, super::SyncOutcome::Successful);
    assert_eq!(report.updated, 1);
    let events = database.with(crate::events::repository::list).unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].id, event_id);
    assert_eq!(events[0].content.title, "After rebuild");
    let cursor: String = database
        .with(|connection| {
            connection
                .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                    row.get(0)
                })
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(cursor, "cursor-v2");
    worker.join().unwrap();
}
