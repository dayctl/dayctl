mod imports;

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
