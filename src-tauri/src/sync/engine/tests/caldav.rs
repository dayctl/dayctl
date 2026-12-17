use super::fixtures::*;
use super::*;
use crate::providers::caldav::test_server::{Reply, Server as DavServer};
use crate::providers::caldav::{CalDavProvider, CalDavTransport, discover};

struct Resolver(CalDavProvider);

impl ProviderResolver for Resolver {
    fn resolve(
        &self,
        _identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        Ok(&self.0)
    }
}

fn multistatus(body: &str) -> Reply {
    let body = format!(
        r#"<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">{body}</multistatus>"#
    );
    Reply::new(
        "207 Multi-Status",
        "Content-Type: application/xml\r\n",
        body.as_bytes(),
    )
}

fn response(href: &str, props: &str) -> String {
    format!(
        "<response><href>{href}</href><propstat><prop>{props}</prop>\
         <status>HTTP/1.1 200 OK</status></propstat></response>"
    )
}

fn token(value: &str) -> Reply {
    multistatus(&response(
        "/dav/cal/",
        &format!("<sync-token>{value}</sync-token>"),
    ))
}

fn ics(uid: &str, title: &str, extra: &str) -> String {
    format!(
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:{uid}\r\n\
         DTSTART:20261217T090000Z\r\nDTEND:20261217T100000Z\r\nSUMMARY:{title}\r\n\
         X-KEEP:yes\r\n{extra}END:VEVENT\r\nEND:VCALENDAR\r\n"
    )
}

fn inventory(resources: &[(&str, &str, &str)]) -> [Reply; 2] {
    let listed: String = resources
        .iter()
        .map(|(name, etag, _)| {
            response(
                &format!("/dav/cal/{name}"),
                &format!("<getetag>{etag}</getetag>"),
            )
        })
        .collect();
    let loaded: String = resources
        .iter()
        .map(|(name, etag, body)| {
            response(
                &format!("/dav/cal/{name}"),
                &format!("<getetag>{etag}</getetag><c:calendar-data>{body}</c:calendar-data>"),
            )
        })
        .collect();

    [multistatus(&listed), multistatus(&loaded)]
}

fn full(version: &str, resources: &[(&str, &str, &str)]) -> Vec<Reply> {
    let [listed, loaded] = inventory(resources);

    vec![token(version), listed, loaded]
}

fn resource(etag: &str, body: &str) -> Reply {
    Reply::new(
        "200 OK",
        &format!("Content-Type: text/calendar\r\nETag: {etag}\r\n"),
        body.as_bytes(),
    )
}

struct Fixture {
    _temp: TempDatabase,
    database: Arc<crate::database::Database>,
    engine: SyncEngine,
    server: DavServer,
    account_id: String,
    calendar_id: String,
}

fn fixture(replies: Vec<Reply>) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let server = DavServer::start(replies);
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    let url = format!("http://127.0.0.1:{}/dav/cal/", server.port);
    database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET provider_calendar_id = ?2 WHERE id = ?1",
                rusqlite::params![calendar_id, url],
            )?;
            Ok(())
        })
        .unwrap();
    let provider = CalDavProvider {
        loopback: Some(CalDavTransport::loopback(server.port)),
        rediscover: false,
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)));

    Fixture {
        _temp: temp,
        database,
        engine,
        server,
        account_id,
        calendar_id,
    }
}

impl Fixture {
    fn sync(&self) -> crate::database::Result<crate::sync::engine::SyncReport> {
        self.engine
            .sync_account_with_credential(&self.account_id, "password")
    }

    fn titles(&self) -> Vec<String> {
        self.database
            .with(|connection| {
                let mut statement = connection.prepare(
                    "SELECT title FROM events WHERE deleted_at IS NULL ORDER BY title, id",
                )?;
                let titles = statement
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                Ok(titles)
            })
            .unwrap()
    }

    fn event_id(&self) -> String {
        self.database
            .with(|connection| {
                connection
                    .query_row("SELECT id FROM events", [], |row| row.get(0))
                    .map_err(Into::into)
            })
            .unwrap()
    }

    fn count(&self, table: &str) -> i64 {
        self.database
            .with(|connection| {
                connection
                    .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                        row.get(0)
                    })
                    .map_err(Into::into)
            })
            .unwrap()
    }

    fn rename(&self, id: &str, title: &str) -> crate::database::Result<()> {
        self.database.with(|connection| {
            crate::events::repository::update(
                connection,
                id,
                EventInput {
                    calendar_id: None,
                    title: title.to_owned(),
                    all_day: false,
                    starts_at: "2026-12-17T09:00:00.000Z".to_owned(),
                    ends_at: "2026-12-17T10:00:00.000Z".to_owned(),
                    location: None,
                    description: None,
                },
            )
            .map(|_| ())
        })
    }
}

fn delta(version: &str, body: &str) -> Reply {
    multistatus(&format!("{body}<sync-token>{version}</sync-token>"))
}

fn gone(name: &str) -> String {
    format!(
        "<response><href>/dav/cal/{name}</href><status>HTTP/1.1 404 Not Found</status></response>"
    )
}

#[test]
fn imports_then_applies_only_reported_changes() {
    let first = ics("one", "One", "");
    let second = ics("two", "Two", "");
    let renamed = ics("one", "Renamed", "");
    let [_, loaded] = inventory(&[("one.ics", "\"2\"", &renamed)]);
    let mut replies = full(
        "t1",
        &[("one.ics", "\"1\"", &first), ("two.ics", "\"1\"", &second)],
    );
    replies.push(token("t1"));
    replies.push(token("t2"));
    replies.push(delta(
        "t2",
        &(response("/dav/cal/one.ics", "<getetag>\"2\"</getetag>") + &gone("two.ics")),
    ));
    replies.push(loaded);
    let fixture = fixture(replies);

    assert_eq!(fixture.sync().unwrap().inserted, 2);
    fixture.sync().unwrap();
    assert_eq!(fixture.titles(), ["One", "Two"]);
    assert_eq!(fixture.sync().unwrap().deleted, 1);
    assert_eq!(fixture.titles(), ["Renamed"]);

    let requests = fixture.server.finish();
    assert_eq!(requests.len(), 7);
    assert!(String::from_utf8_lossy(&requests[5].body).contains("<d:sync-token>t1</d:sync-token>"));
    assert!(!String::from_utf8_lossy(&requests[6].body).contains("two.ics"));
}

#[test]
fn a_rejected_change_token_falls_back_to_comparing_etags() {
    let first = ics("one", "One", "");
    let second = ics("two", "Two", "");
    let added = ics("two", "Two", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &first)]);
    replies.push(token("t2"));
    replies.push(Reply::status("403 Forbidden"));
    let [listed, _] = inventory(&[("one.ics", "\"1\"", &first), ("two.ics", "\"1\"", &second)]);
    let [_, loaded] = inventory(&[("two.ics", "\"1\"", &added)]);
    replies.extend([listed, loaded]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["One", "Two"]);
    let requests = fixture.server.finish();
    assert!(!String::from_utf8_lossy(&requests.last().unwrap().body).contains("one.ics"));
}

#[test]
fn an_oversized_batch_is_split_and_an_oversized_resource_is_reported() {
    let body = ics("one", "One", "");
    let huge = "x".repeat(4 * 1024 * 1024 + 1);
    let names = [
        ("big.ics", "\"1\"", body.as_str()),
        ("one.ics", "\"1\"", body.as_str()),
    ];
    let [listed, _] = inventory(&names);
    let [_, loaded] = inventory(&names[1..]);
    let oversized = || Reply::new("207 Multi-Status", "", huge.as_bytes());
    let fixture = fixture(vec![
        token("t1"),
        listed,
        oversized(),
        oversized(),
        Reply::new("200 OK", "ETag: \"1\"\r\n", huge.as_bytes()),
        loaded,
    ]);

    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn an_incomplete_response_deletes_nothing() {
    let body = ics("one", "One", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.push(token("t2"));
    replies.push(token("t2"));
    let [listed, _] = inventory(&[("one.ics", "\"2\"", &body)]);
    replies.push(listed);
    replies.push(multistatus(""));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn an_unsupported_resource_is_reported_and_keeps_its_earlier_events() {
    let supported = ics("one", "One", "");
    let unsupported = ics("one", "One", "RRULE:FREQ=HOURLY\r\n");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &supported)]);
    replies.push(token("t2"));
    replies.extend(full("t2", &[("one.ics", "\"2\"", &unsupported)]));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    let report = fixture.sync().unwrap();

    assert_eq!(report.outcome, SyncOutcome::Failed);
    assert_eq!(fixture.titles(), ["One"]);
}

#[test]
fn an_edit_is_written_conditionally_and_keeps_unknown_properties() {
    let body = ics("one", "One", "");
    let changed = ics("one", "Renamed", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([
        resource("\"1\"", &body),
        Reply::status("204 No Content"),
        resource("\"2\"", &changed),
        token("t1"),
    ]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.rename(&fixture.event_id(), "Renamed").unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let requests = fixture.server.finish();
    let put = requests
        .iter()
        .find(|request| request.line.starts_with("PUT /dav/cal/one.ics "))
        .unwrap();
    assert_eq!(put.header("if-match"), Some("\"1\""));
    let sent = String::from_utf8(put.body.clone()).unwrap();
    assert!(sent.contains("SUMMARY:Renamed\r\n") && sent.contains("X-KEEP:yes\r\n"));
}

#[test]
fn a_remote_change_becomes_a_conflict_instead_of_being_overwritten() {
    let body = ics("one", "One", "");
    let remote = ics("one", "Remote", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        token("t1"),
    ]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.rename(&fixture.event_id(), "Local").unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_conflicts"), 1);
    assert_eq!(fixture.titles(), ["Local"]);
    assert!(
        fixture
            .server
            .finish()
            .iter()
            .all(|request| !request.line.starts_with("PUT "))
    );
}

#[test]
fn an_interrupted_create_is_recognized_on_retry_without_a_duplicate() {
    let [listed, _] = inventory(&[]);
    let mut replies = vec![token("t1"), listed];
    replies.push(Reply::status("503 Unavailable"));
    let fixture = fixture(replies);
    fixture.sync().unwrap();
    let event = fixture
        .database
        .with(|connection| {
            crate::events::repository::create(
                connection,
                EventInput {
                    calendar_id: Some(fixture.calendar_id.clone()),
                    title: "New".to_owned(),
                    all_day: true,
                    starts_at: "2026-12-17".to_owned(),
                    ends_at: "2026-12-18".to_owned(),
                    location: None,
                    description: None,
                },
            )
        })
        .unwrap();

    let _ = fixture.sync();

    assert_eq!(fixture.count("sync_outbox"), 1);
    assert_eq!(fixture.titles(), ["New"]);
    let requests = fixture.server.finish();
    let name = format!("PUT /dav/cal/{}_yellowey.ics ", event.id.replace('-', ""));
    let put = requests
        .iter()
        .find(|request| request.line.starts_with(&name))
        .unwrap();
    assert_eq!(put.header("if-none-match"), Some("*"));
}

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
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)));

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
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)));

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

impl Fixture {
    fn conflicted(replies: Vec<Reply>) -> Self {
        let body = ics("one", "One", "");
        let remote = ics("one", "Remote", "");
        let mut all = full("t1", &[("one.ics", "\"1\"", &body)]);
        all.extend([
            resource("\"9\"", &remote),
            resource("\"9\"", &remote),
            token("t1"),
        ]);
        all.extend(replies);
        let fixture = fixture(all);
        fixture.sync().unwrap();
        fixture.rename(&fixture.event_id(), "Local").unwrap();
        fixture.sync().unwrap();
        fixture
    }

    fn resolve(&self, resolution: crate::sync::conflicts::ConflictResolution) {
        let conflict = self.engine.list_conflicts(None).unwrap().remove(0);
        self.engine
            .resolve_with_credential(
                &conflict.summary.id,
                &conflict.summary.revision,
                resolution,
                "password",
            )
            .unwrap();
    }

    fn delete(&self) -> crate::database::Result<()> {
        let id = self.event_id();
        self.database
            .with(|connection| crate::events::repository::delete(connection, &id))
    }
}

#[test]
fn a_conflict_can_be_resolved_with_the_server_version() {
    let remote = ics("one", "Remote", "");
    let fixture = Fixture::conflicted(vec![resource("\"9\"", &remote)]);

    fixture.resolve(crate::sync::conflicts::ConflictResolution::UseRemote);

    assert_eq!(fixture.titles(), ["Remote"]);
    assert_eq!(fixture.count("sync_conflicts"), 0);
    assert_eq!(fixture.count("sync_outbox"), 0);
}

#[test]
fn a_conflict_can_be_resolved_with_the_local_version() {
    let remote = ics("one", "Remote", "");
    let local = ics("one", "Local", "");
    let fixture = Fixture::conflicted(vec![
        resource("\"9\"", &remote),
        resource("\"9\"", &remote),
        Reply::status("204 No Content"),
        resource("\"10\"", &local),
        token("t1"),
    ]);

    fixture.resolve(crate::sync::conflicts::ConflictResolution::KeepLocal);
    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["Local"]);
    assert_eq!(fixture.count("sync_conflicts"), 0);
    let requests = fixture.server.finish();
    let put = requests
        .iter()
        .find(|request| request.line.starts_with("PUT "))
        .unwrap();
    assert_eq!(put.header("if-match"), Some("\"9\""));
}

#[test]
fn a_deletion_is_conditional() {
    let body = ics("one", "One", "");
    let mut replies = full("t1", &[("one.ics", "\"1\"", &body)]);
    replies.extend([Reply::status("204 No Content"), token("t1")]);
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    fixture.delete().unwrap();
    fixture.sync().unwrap();

    assert_eq!(fixture.count("sync_outbox"), 0);
    let requests = fixture.server.finish();
    let delete = requests
        .iter()
        .find(|request| request.line.starts_with("DELETE /dav/cal/one.ics "))
        .unwrap();
    assert_eq!(delete.header("if-match"), Some("\"1\""));
}

#[test]
fn a_server_without_change_tokens_is_read_completely_each_time() {
    let body = ics("one", "One", "");
    let mut replies = full("", &[("one.ics", "\"1\"", &body)]);
    replies.push(token(""));
    replies.extend(full("", &[]));
    let fixture = fixture(replies);

    fixture.sync().unwrap();
    assert_eq!(fixture.sync().unwrap().deleted, 1);
    assert!(fixture.titles().is_empty());
}

#[test]
fn a_differently_encoded_href_is_the_same_resource() {
    let body = ics("one", "One", "");
    let [listed, _] = inventory(&[("a%40b.ics", "\"1\"", &body)]);
    let [_, loaded] = inventory(&[("a@b.ics", "\"1\"", &body)]);
    let fixture = fixture(vec![token("t1"), listed, loaded]);

    fixture.sync().unwrap();

    assert_eq!(fixture.titles(), ["One"]);
}

#[path = "caldav_series.rs"]
mod series;

#[path = "caldav_live.rs"]
mod live;
