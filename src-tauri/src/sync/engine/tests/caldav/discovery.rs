use super::*;

#[test]
fn a_calendar_gone_from_a_complete_discovery_stays_cached_and_read_only() {
    let body = ics("one", "One", "");
    let server = DavServer::start(vec![
        multistatus(&response(
            "/dav/",
            "<current-user-principal><href>/dav/me/</href></current-user-principal>",
        )),
        multistatus(&response(
            "/dav/me/",
            "<c:calendar-home-set><href>/dav/home/</href></c:calendar-home-set>",
        )),
        multistatus(&response(
            "/dav/home/new/",
            "<resourcetype><collection/><c:calendar/></resourcetype><displayname>New</displayname>",
        )),
        token("t1"),
        multistatus(""),
    ]);
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                EventInput {
                    calendar_id: Some(calendar_id.clone()),
                    title: body.len().to_string(),
                    all_day: true,
                    starts_at: "2026-12-17".to_owned(),
                    ends_at: "2026-12-18".to_owned(),
                    location: None,
                    description: None,
                },
            )
        })
        .unwrap();
    let provider = CalDavProvider {
        loopback: Some(CalDavTransport::loopback(server.port)),
        rediscover: true,
        scheduling: false,
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)))
        .with_metadata_refresh();

    let report = engine
        .sync_account_with_credential(&account_id, "password")
        .unwrap();
    assert!(report.changed);

    let state: (String, i64, i64) = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT access_level, sync_enabled,
                     (SELECT count(*) FROM events WHERE deleted_at IS NULL)
                     FROM calendars WHERE id = ?1",
                    [&calendar_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(state, ("reader".to_owned(), 0, 1));
    assert!(
        server
            .finish()
            .iter()
            .all(|request| !request.line.starts_with("PUT "))
    );
}

#[test]
fn a_failed_rediscovery_is_reported_and_keeps_calendars() {
    let server = DavServer::start((0..3).map(|_| Reply::status("500 Server Error")).collect());
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_caldav_calendar(&database, "https://dav.example");
    let provider = CalDavProvider {
        loopback: Some(CalDavTransport::loopback(server.port)),
        rediscover: true,
        scheduling: false,
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)))
        .with_metadata_refresh();

    let report = engine
        .sync_account_with_credential(&account_id, "password")
        .unwrap();

    assert_ne!(report.outcome, SyncOutcome::Successful);
    assert!(
        report
            .failures
            .iter()
            .any(|failure| failure.stage == "discover calendars")
    );
    let calendars = database.with(crate::calendars::repository::list).unwrap();
    assert!(
        calendars
            .iter()
            .any(|calendar| { calendar.account_id.as_deref() == Some(account_id.as_str()) })
    );
}

#[test]
fn discovery_maps_collections_and_permissions() {
    let home = [
        response(
            "/dav/home/work/",
            "<resourcetype><collection/><c:calendar/></resourcetype>\
             <displayname>Work &amp; play</displayname>\
             <current-user-privilege-set><privilege><write/></privilege></current-user-privilege-set>",
        ),
        response(
            "/dav/home/shared",
            "<resourcetype><collection/><c:calendar/></resourcetype>",
        ),
        response(
            "/dav/home/tasks/",
            "<resourcetype><collection/><c:calendar/></resourcetype>\
             <c:supported-calendar-component-set><c:comp name=\"VTODO\"/></c:supported-calendar-component-set>",
        ),
        response("/dav/home/", "<resourcetype><collection/></resourcetype>"),
    ]
    .concat();
    let server = DavServer::start(vec![
        multistatus(&response(
            "/dav/",
            "<current-user-principal><href>/dav/me/</href></current-user-principal>",
        )),
        multistatus(&response(
            "/dav/me/",
            "<c:calendar-home-set><href>/dav/home/</href></c:calendar-home-set>",
        )),
        multistatus(&home),
    ]);

    let calendars = discover(&CalDavTransport::loopback(server.port), "user", "password").unwrap();

    let found: Vec<_> = calendars
        .iter()
        .map(|calendar| {
            (
                calendar.name.as_str(),
                calendar.access_level.as_db(),
                calendar.provider_calendar_id.ends_with('/'),
            )
        })
        .collect();
    assert_eq!(
        found,
        [
            ("Work & play", "writer", true),
            ("Calendar", "reader", true)
        ]
    );
}

#[test]
fn discovery_never_follows_a_principal_to_another_origin() {
    let server = DavServer::start(vec![multistatus(&response(
        "/dav/",
        "<current-user-principal><href>http://evil.example/me/</href></current-user-principal>",
    ))]);

    let error = discover(&CalDavTransport::loopback(server.port), "user", "password").unwrap_err();

    assert_eq!(error.into_provider().reason, SyncReason::AccountMismatch);
    assert_eq!(server.finish().len(), 1);
}
