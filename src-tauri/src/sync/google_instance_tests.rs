use std::path::PathBuf;
use std::sync::Arc;
use std::thread;

use serde_json::{Value, json};
use tiny_http::{Response, Server};
use uuid::Uuid;

use super::engine::SyncEngine;
use crate::database::Database;
use crate::events::range::{self, RangeItem};
use crate::events::range_request::RangeRequest;
use crate::providers::google::GoogleApi;
use crate::recurrence::Limits;

struct TempDatabase(PathBuf);

impl TempDatabase {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("dayctl-instances-{}", Uuid::new_v4())))
    }

    fn path(&self) -> PathBuf {
        self.0.join("calendar.sqlite3")
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub(super) fn instance(master: &str, start: &str, summary: &str, hour: u32, minute: u32) -> Value {
    let compact = start.replace('-', "");
    json!({
        "id": format!("{master}_{compact}T{hour:02}{minute:02}00Z"),
        "etag": format!("\"{master}-{compact}\""),
        "status": "confirmed",
        "summary": summary,
        "recurringEventId": master,
        "originalStartTime": { "dateTime": format!("{start}T{hour:02}:{minute:02}:00Z") },
        "start": { "dateTime": format!("{start}T{hour:02}:{minute:02}:00Z") },
        "end": { "dateTime": format!("{start}T{:02}:{minute:02}:00Z", hour + 1) },
    })
}

pub(super) fn all_day_instance(master: &str, day: &str, summary: &str, next: &str) -> Value {
    json!({
        "id": format!("{master}_{}", day.replace('-', "")),
        "etag": format!("\"{master}-{day}\""),
        "status": "confirmed",
        "summary": summary,
        "recurringEventId": master,
        "originalStartTime": { "date": day },
        "start": { "date": day },
        "end": { "date": next },
    })
}

pub(super) fn serve(pages: Vec<(&'static str, String)>) -> (String, thread::JoinHandle<()>) {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let worker = thread::spawn(move || {
        for (query, body) in pages {
            let request = loop {
                let request = server
                    .recv_timeout(std::time::Duration::from_secs(5))
                    .unwrap()
                    .expect("expected another request");

                let path = request.url().split('?').next().unwrap_or_default();
                if !path.contains("/events/") {
                    break request;
                }
                request.respond(Response::empty(404)).unwrap();
            };
            assert_eq!(request.method(), &tiny_http::Method::Get);
            assert!(
                request.url().contains(query),
                "{} should contain {query}",
                request.url()
            );
            let status = if body == "GONE" { 410 } else { 200 };
            request
                .respond(
                    Response::from_string(if status == 410 { "{}" } else { &body })
                        .with_status_code(status),
                )
                .unwrap();
        }

        while let Ok(Some(request)) = server.recv_timeout(std::time::Duration::from_millis(500)) {
            request.respond(Response::empty(404)).unwrap();
        }
    });
    (format!("http://{address}/calendar/v3/"), worker)
}

pub(super) fn page(items: &[Value], next_page: Option<&str>, next_sync: Option<&str>) -> String {
    let mut body = json!({ "items": items });
    if let Some(token) = next_page {
        body["nextPageToken"] = json!(token);
    }
    if let Some(token) = next_sync {
        body["nextSyncToken"] = json!(token);
    }
    body.to_string()
}

pub(super) fn visible(
    database: &Database,
    first: &str,
    end: &str,
    zone: &str,
) -> Vec<(String, String)> {
    let request: RangeRequest =
        serde_json::from_value(json!({ "startDate": first, "endDate": end, "timeZone": zone }))
            .unwrap();
    let window = request.window(&Limits::default()).unwrap();
    let mut items = database
        .with(|connection| range::list(connection, &window, &Limits::default()))
        .unwrap()
        .items;
    assert!(
        items
            .iter()
            .all(|item: &RangeItem| item.occurrence.is_none())
    );
    items.sort_by(|a, b| a.event.content.starts_at.cmp(&b.event.content.starts_at));
    items
        .into_iter()
        .map(|item| (item.event.content.title, item.event.content.starts_at))
        .collect()
}

fn setup(base: &str) -> (TempDatabase, Arc<Database>, SyncEngine, String) {
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "subject-1",
                "p@example.com",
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
    let api = GoogleApi::with_base_url(base, false).unwrap();
    let engine = SyncEngine::with_api(database.clone(), api);
    (temp, database, engine, account.id)
}

#[test]
fn recurring_instances_across_pages_are_stored_and_visible_in_ranges() {
    let first = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
        all_day_instance("holiday", "2026-12-25", "Holiday", "2026-12-26"),
    ];
    let second = [
        instance("weekly", "2026-12-16", "Review", 14, 30),
        instance("weekly", "2026-12-23", "Review", 14, 30),
        json!({"id": "plain", "etag": "p", "status": "confirmed", "summary": "Lunch",
            "start": {"dateTime": "2026-12-14T12:00:00Z"}, "end": {"dateTime": "2026-12-14T13:00:00Z"}}),
    ];
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&first, Some("page-two"), None)),
        ("pageToken=page-two", page(&second, None, Some("token-one"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);

    let report = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_eq!(report.inserted, 6);
    let titles = visible(&database, "2026-12-14", "2026-12-28", "UTC");
    assert_eq!(titles.len(), 6);
    assert!(titles.iter().any(|(title, _)| title == "Holiday"));
    worker.join().unwrap();
}

fn count(database: &Database, sql: &str) -> i64 {
    database
        .with(|connection| Ok(connection.query_row(sql, [], |row| row.get(0))?))
        .unwrap()
}

fn token(database: &Database) -> Option<String> {
    database
        .with(|connection| {
            Ok(
                connection.query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                    row.get(0)
                })?,
            )
        })
        .unwrap()
}

fn event_ids(database: &Database) -> Vec<(String, String)> {
    database
        .with(|connection| {
            let mut statement = connection
                .prepare("SELECT title, id FROM events WHERE deleted_at IS NULL ORDER BY title")?;
            Ok(statement
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?)
        })
        .unwrap()
}

#[test]
fn incremental_changes_add_move_modify_and_cancel_instances_without_duplicates() {
    let initial = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
        all_day_instance("holiday", "2026-12-25", "Holiday", "2026-12-26"),
    ];
    let mut moved = instance("daily", "2026-12-15", "Standup (moved)", 9, 0);
    moved["etag"] = json!("\"moved\"");
    moved["start"] = json!({"dateTime": "2026-12-15T16:00:00+01:00", "timeZone": "Europe/Prague"});
    moved["end"] = json!({"dateTime": "2026-12-15T17:00:00+01:00", "timeZone": "Europe/Prague"});
    let cancelled = json!({"id": "daily_20261214T090000Z", "etag": "\"gone\"", "status": "cancelled",
        "recurringEventId": "daily", "originalStartTime": {"dateTime": "2026-12-14T09:00:00Z"}});
    let added = instance("daily", "2026-12-16", "Standup", 9, 0);
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        (
            "syncToken=t1",
            page(&[moved, cancelled, added], None, Some("t2")),
        ),
        ("syncToken=t2", page(&[], None, Some("t3"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);

    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    let before = event_ids(&database);
    let report = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_eq!((report.inserted, report.updated, report.deleted), (1, 1, 1));
    let after = event_ids(&database);
    assert_eq!(after.len(), 3);
    let id_of = |title: &str, list: &[(String, String)]| {
        list.iter()
            .find(|(name, _)| name == title)
            .map(|(_, id)| id.clone())
    };
    assert_eq!(id_of("Holiday", &before), id_of("Holiday", &after));
    assert_eq!(
        visible(&database, "2026-12-14", "2026-12-18", "Europe/Prague"),
        [
            (
                "Standup (moved)".to_owned(),
                "2026-12-15T15:00:00.000Z".to_owned()
            ),
            ("Standup".to_owned(), "2026-12-16T09:00:00.000Z".to_owned()),
        ]
    );
    assert_eq!(
        count(&database, "SELECT count(*) FROM external_event_links"),
        4
    );
    worker.join().unwrap();
}

#[test]
fn recovered_instances_survive_a_restart() {
    let items = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let (base, worker) = serve(vec![("singleEvents=true", page(&items, None, Some("t1")))]);
    let (temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    drop(engine);
    drop(database);

    let reopened = Database::new(temp.path());

    assert_eq!(
        visible(&reopened, "2026-12-14", "2026-12-15", "UTC").len(),
        1
    );
    worker.join().unwrap();
}

#[test]
fn a_malformed_or_interrupted_response_keeps_cached_instances_and_the_cursor() {
    let initial = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let broken = json!({"id": "daily_x", "etag": "e", "status": "confirmed", "summary": "Bad"});
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        ("syncToken=t1", page(&[broken], None, Some("t2"))),
        ("syncToken=t1", "{".to_owned()),
    ]);
    let (_temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    let malformed = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    database
        .with(|connection| {
            Ok(connection.execute("UPDATE calendar_sync_state SET retry_after = NULL", [])?)
        })
        .unwrap();
    let truncated = engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    assert_ne!(malformed.outcome, super::SyncOutcome::Successful);
    assert_ne!(truncated.outcome, super::SyncOutcome::Successful);
    assert_eq!(token(&database).as_deref(), Some("t1"));
    assert_eq!(
        visible(&database, "2026-12-14", "2026-12-15", "UTC").len(),
        1
    );
    worker.join().unwrap();
}

#[test]
fn an_expired_cursor_rebuilds_without_losing_identity() {
    let initial = [instance("daily", "2026-12-14", "Standup", 9, 0)];
    let rebuilt = [
        instance("daily", "2026-12-14", "Standup", 9, 0),
        instance("daily", "2026-12-15", "Standup", 9, 0),
    ];
    let (base, worker) = serve(vec![
        ("singleEvents=true", page(&initial, None, Some("t1"))),
        ("syncToken=t1", "GONE".to_owned()),
        ("singleEvents=true", page(&rebuilt, None, Some("t2"))),
    ]);
    let (_temp, database, engine, account) = setup(&base);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();
    let first = event_ids(&database);
    engine
        .sync_account_with_credential(&account, "token")
        .unwrap();

    let after = event_ids(&database);
    assert_eq!(after.len(), 2);
    assert!(after.iter().any(|entry| first.contains(entry)));
    assert_eq!(token(&database).as_deref(), Some("t2"));
    worker.join().unwrap();
}
