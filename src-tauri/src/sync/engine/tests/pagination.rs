use super::fixtures::*;
use super::*;

#[test]
fn syncs_pages_updates_deletions_without_duplicates_and_survives_restart() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        let responses = [
            (
                "maxResults=250",
                r#"{"items":[{"id":"one","etag":"a","status":"confirmed","summary":"First","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"page-two"}"#,
            ),
            (
                "pageToken=page-two",
                r#"{"items":[{"id":"two","etag":"b","status":"confirmed","summary":"Second","start":{"date":"2026-12-08"},"end":{"date":"2026-12-09"}},{"id":"three","etag":"c","status":"confirmed","summary":"Third","start":{"date":"2026-12-09"},"end":{"date":"2026-12-10"}}],"nextSyncToken":"token-one"}"#,
            ),
            (
                "syncToken=token-one",
                r#"{"items":[{"id":"one","etag":"a2","status":"confirmed","summary":"Renamed","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"token-two"}"#,
            ),
            (
                "syncToken=token-two",
                r#"{"items":[{"id":"two","etag":"b2","status":"cancelled"}],"nextSyncToken":"token-three"}"#,
            ),
        ];
        for (query, body) in responses {
            let request = server.recv().unwrap();
            assert!(request.url().contains(query));
            request.respond(Response::from_string(body)).unwrap();
        }
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "subject-1",
                "person@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "calendar@example.com".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);

    let initial_report = engine
        .sync_account_with_credential(&account.id, "test-access-token")
        .unwrap();
    assert_eq!(initial_report.inserted, 3);
    assert_eq!(initial_report.outcome, super::SyncOutcome::Successful);
    let first = database.with(crate::events::repository::list).unwrap();
    assert_eq!(first.len(), 3);
    let stable_id = first
        .iter()
        .find(|event| event.content.title == "First")
        .unwrap()
        .id
        .clone();

    let update_report = engine
        .sync_account_with_credential(&account.id, "test-access-token")
        .unwrap();
    assert_eq!(update_report.updated, 1);
    let updated = database.with(crate::events::repository::list).unwrap();
    assert_eq!(updated.len(), 3);
    let renamed = updated
        .iter()
        .find(|event| event.content.title == "Renamed")
        .unwrap();
    assert_eq!(renamed.id, stable_id);
    let links = database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT count(*) FROM external_event_links", [], |row| {
                    row.get::<_, u32>(0)
                })?,
            )
        })
        .unwrap();
    assert_eq!(links, 3);

    let delete_report = engine
        .sync_account_with_credential(&account.id, "test-access-token")
        .unwrap();
    assert_eq!(delete_report.deleted, 1);
    assert_eq!(
        database
            .with(crate::events::repository::list)
            .unwrap()
            .len(),
        2
    );
    drop(engine);
    drop(database);
    let reopened = crate::database::Database::new(temp.path());
    assert_eq!(
        reopened
            .with(crate::events::repository::list)
            .unwrap()
            .len(),
        2
    );
    worker.join().unwrap();
}
#[test]
fn committed_pages_are_reported_when_a_later_page_fails() {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        let first = server.recv().unwrap();
        first.respond(Response::from_string(
                r#"{"items":[{"id":"committed","etag":"v1","summary":"Committed","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"second"}"#,
            )).unwrap();
        let second = server.recv().unwrap();
        second.respond(Response::from_string(
                r#"{"items":[{"id":"invalid","summary":"Missing dates"}],"nextSyncToken":"must-not-commit"}"#,
            )).unwrap();
    });
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(
        &database,
        "subject-partial-page",
        "partial@example.com",
        "calendar-partial-page",
    );
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    let report = engine
        .sync_account_with_credential(&account_id, "test-token")
        .unwrap();
    assert_eq!(report.outcome, super::SyncOutcome::Failed);
    assert!(report.changed);
    assert!(report.sqlite_committed);
    assert_eq!(report.inserted, 1);
    assert_eq!(
        database
            .with(crate::events::repository::list)
            .unwrap()
            .len(),
        1
    );
    let cursor: Option<String> = database
        .with(|connection| {
            connection
                .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                    row.get(0)
                })
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(cursor, None);
    worker.join().unwrap();
}
