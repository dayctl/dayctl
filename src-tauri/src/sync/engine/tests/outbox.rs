use super::fixtures::stable_google_event_id;
use super::fixtures::*;
use super::*;

#[test]
fn outbox_creates_one_stable_remote_event_and_clears_after_reconciliation() {
    use tiny_http::Method;

    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "subject-outbox",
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
    let calendar_id: String = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT id FROM calendars WHERE account_id = ?1",
                    [&account.id],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    let event = database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                crate::events::model::EventInput {
                    calendar_id: Some(calendar_id),
                    title: "Local-first".into(),
                    starts_at: "2026-12-07T09:00:00.000Z".into(),
                    ends_at: "2026-12-07T10:00:00.000Z".into(),
                    ..Default::default()
                },
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::events::repository::update(
                connection,
                &event.id,
                crate::events::model::EventInput {
                    calendar_id: Some(event.calendar_id.clone()),
                    title: "Edited before sync".into(),
                    starts_at: "2026-12-07T09:00:00.000Z".into(),
                    ends_at: "2026-12-07T10:00:00.000Z".into(),
                    ..Default::default()
                },
            )
        })
        .unwrap();
    drop(database);
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let remote_id = stable_google_event_id(&event.id).unwrap();
    let worker = thread::spawn(move || {
        let get = server.recv().unwrap();
        assert_eq!(get.method(), &Method::Get);
        assert!(get.url().ends_with(&format!("/events/{remote_id}")));
        get.respond(Response::empty(404)).unwrap();
        let mut insert = server.recv().unwrap();
        assert_eq!(insert.method(), &Method::Post);
        let mut body = String::new();
        insert.as_reader().read_to_string(&mut body).unwrap();
        let request: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(request["id"], remote_id);
        assert_eq!(request["summary"], "Edited before sync");
        insert.respond(Response::from_string(format!(r#"{{"id":"{remote_id}","etag":"remote-v1","status":"confirmed","summary":"Edited before sync","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}"#)).with_status_code(200)).unwrap();
        let list = server.recv().unwrap();
        assert_eq!(list.method(), &Method::Get);
        list.respond(Response::from_string(format!(r#"{{"items":[{{"id":"{remote_id}","etag":"remote-v1","status":"confirmed","summary":"Edited before sync","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}],"nextSyncToken":"sync-1"}}"#)))
            .unwrap();
        let mut patch = server.recv().unwrap();
        assert_eq!(patch.method(), &Method::Patch);
        assert!(
            patch.headers().iter().any(
                |header| header.field.equiv("If-Match") && header.value.as_str() == "remote-v1"
            )
        );
        let mut body = String::new();
        patch.as_reader().read_to_string(&mut body).unwrap();
        assert!(body.contains("Updated"));
        patch.respond(Response::from_string(format!(r#"{{"id":"{remote_id}","etag":"remote-v2","status":"confirmed","summary":"Updated","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}"#)).with_status_code(200)).unwrap();
        server
            .recv()
            .unwrap()
            .respond(Response::from_string(
                r#"{"items":[],"nextSyncToken":"sync-2"}"#,
            ))
            .unwrap();
        let delete = server.recv().unwrap();
        assert_eq!(delete.method(), &Method::Delete);
        assert!(
            delete.headers().iter().any(
                |header| header.field.equiv("If-Match") && header.value.as_str() == "remote-v2"
            )
        );
        delete.respond(Response::empty(204)).unwrap();
        server
            .recv()
            .unwrap()
            .respond(Response::from_string(
                r#"{"items":[],"nextSyncToken":"sync-3"}"#,
            ))
            .unwrap();
    });
    let api = crate::providers::google::GoogleApi::with_base_url(
        &format!("http://{address}/calendar/v3/"),
        false,
    )
    .unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    engine
        .sync_account_with_credential(&account.id, "test-token")
        .unwrap();
    let state = database
        .with(|connection| {
            Ok((
                connection.query_row(
                    "SELECT count(*) FROM external_event_links WHERE event_id = ?1",
                    [&event.id],
                    |row| row.get::<_, u32>(0),
                )?,
                connection.query_row(
                    "SELECT count(*) FROM sync_outbox WHERE event_id = ?1",
                    [&event.id],
                    |row| row.get::<_, u32>(0),
                )?,
            ))
        })
        .unwrap();
    assert_eq!(state, (1, 0));
    database
        .with(|connection| {
            crate::events::repository::update(
                connection,
                &event.id,
                crate::events::model::EventInput {
                    calendar_id: Some(event.calendar_id.clone()),
                    title: "Updated".into(),
                    starts_at: "2026-12-07T09:00:00.000Z".into(),
                    ends_at: "2026-12-07T10:00:00.000Z".into(),
                    ..Default::default()
                },
            )
        })
        .unwrap();
    engine
        .sync_account_with_credential(&account.id, "test-token")
        .unwrap();
    assert_eq!(
        database.with(crate::events::repository::list).unwrap()[0]
            .content
            .title,
        "Updated"
    );
    database
        .with(|connection| crate::events::repository::delete(connection, &event.id))
        .unwrap();
    engine
        .sync_account_with_credential(&account.id, "test-token")
        .unwrap();
    assert!(
        database
            .with(crate::events::repository::list)
            .unwrap()
            .is_empty()
    );
    worker.join().unwrap();
}
