use super::*;

#[test]
fn imported_instances_offer_series_scopes() {
    let fixture = Fixture::new();
    series(&fixture);

    let occurrence = fixture.linked("weekly_20261214").occurrence.unwrap();

    assert_eq!(occurrence.original_start, "20261214T090000");
    assert_eq!(occurrence.series_id, fixture.linked("weekly_20261214").id);
}

#[test]
fn an_unreadable_event_is_reported_without_hiding_the_rest_or_moving_the_cursor() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "good", "summary": "Good"}));
    fixture.google.seed(json!({"id": "bad", "summary": "Bad",
        "start": {"dateTime": "not-a-time"}, "end": {"dateTime": "not-a-time"}}));

    fixture.sync();

    assert_eq!(fixture.imported("Good").content.title, "Good");
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendar_sync_state WHERE sync_token IS NULL
             AND last_success_at IS NULL AND last_error_code = 'invalid_timestamp'"
        ),
        1
    );
}

#[test]
fn a_repeated_page_token_stops_the_import_without_saving_a_cursor() {
    let fixture = Fixture::new();
    let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
    let base = format!("http://{}/calendar/v3/", server.server_addr());
    let worker = std::thread::spawn(move || {
        for _ in 0..2 {
            let request = server.recv().unwrap();
            let body = r#"{"items":[],"nextPageToken":"same"}"#;
            request
                .respond(tiny_http::Response::from_string(body))
                .unwrap();
        }
    });
    let api = crate::providers::google::GoogleApi::with_base_url(&base, false).unwrap();
    let engine = super::super::engine::SyncEngine::with_api(fixture.database.clone(), api);

    engine
        .sync_account_with_credential(&fixture.account, "token")
        .unwrap();

    worker.join().unwrap();
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendar_sync_state WHERE sync_token IS NULL
             AND last_error_code = 'invalid_page_token'"
        ),
        1
    );
}

#[test]
fn a_healthy_calendar_does_not_hide_a_failing_one() {
    let fixture = Fixture::new();
    fixture.execute(&format!(
        "INSERT INTO calendars (id, name, color, source, account_id, provider_calendar_id, access_level,
         sync_enabled, created_at, updated_at) SELECT 'broken', 'Broken', color, source, account_id,
         'broken', access_level, 1, created_at, updated_at FROM calendars WHERE id = '{}'",
        fixture.calendar
    ));
    fixture.execute(&format!(
        "INSERT INTO calendar_sync_state (calendar_id, account_id, last_error_code, last_success_at)
         VALUES ('broken', '{}', 'invalid_timestamp', '2026-12-01T00:00:00.000Z')",
        fixture.account
    ));
    fixture.execute(
        "UPDATE calendar_sync_state SET retry_after = '2999-01-01T00:00:00.000Z'
         WHERE calendar_id = 'broken'",
    );

    fixture.sync();

    let accounts = fixture
        .database
        .with(crate::accounts::repository::list)
        .unwrap();
    let account = &accounts[0];
    assert_eq!(account.status, "connected");
    assert_eq!(
        (account.calendar_count, account.failed_calendar_count),
        (2, 1)
    );
    assert_eq!(
        account.sync_error.as_deref(),
        Some("Some events could not be imported.")
    );
}
