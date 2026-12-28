mod reading;

mod service;
pub use service::remote;
pub(super) use service::{Replies, answer, google_api};

use super::super::engine::SyncEngine;
use super::EVENT;
use crate::calendars::model::{AccessLevel, ExternalCalendar};
use crate::calendars::repository;
use crate::database::Database;
use crate::events::model::EventInput;
use crate::providers::google::GoogleApi;
use std::sync::{Arc, Mutex};
use std::thread;
use tiny_http::{Method, Response, Server};
use uuid::Uuid;

pub struct Fixture {
    pub database: Arc<Database>,
    pub engine: SyncEngine,
    pub account: String,
    pub source: String,
    pub destination: String,
    pub(super) event: String,
    pub seen: Arc<Mutex<Vec<(String, String)>>>,
    pub bodies: Arc<Mutex<Vec<String>>>,
    replies: Replies,
    address: String,
    pub directory: std::path::PathBuf,
}

pub fn fixture(move_status: u16, payload: &str) -> Fixture {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::default();
    let recorded = Arc::clone(&seen);
    let bodies: Arc<Mutex<Vec<String>>> = Arc::default();
    let replies: Replies = Arc::default();
    let (sent_bodies, scripted) = (Arc::clone(&bodies), Arc::clone(&replies));
    thread::spawn(move || {
        while let Ok(Some(mut request)) = server.recv_timeout(std::time::Duration::from_secs(30)) {
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let unsized_post = *request.method() == Method::Post && request.body_length().is_none();
            let url = request.url().to_owned();
            recorded
                .lock()
                .unwrap()
                .push((request.method().to_string(), url.clone()));
            sent_bodies.lock().unwrap().push(body);
            let path = url.split('?').next().unwrap_or_default();
            let method = request.method().to_string();
            let scripted = scripted
                .lock()
                .unwrap()
                .iter()
                .find(|reply| reply.0 == method && path.ends_with(&reply.1))
                .map(|reply| (reply.2, reply.3.clone()));
            let (status, body) = if unsized_post {
                (411, "{}".to_owned())
            } else if let Some(reply) = scripted {
                reply
            } else {
                answer(request.method(), path, move_status)
            };
            request
                .respond(Response::from_string(body).with_status_code(status))
                .unwrap();
        }
    });
    let directory = std::env::temp_dir().join(format!("dayctl-move-{}", Uuid::new_v4()));
    let database = Arc::new(Database::new(directory.join("calendar.sqlite3")));
    let api = google_api(&format!("http://{address}/calendar/v3/"));
    let engine = SyncEngine::with_api(database.clone(), api);
    let calendar = |id: &str| ExternalCalendar {
        provider_calendar_id: id.to_owned(),
        name: id.to_owned(),
        access_level: AccessLevel::Writer,
        color: None,
        rename_scope: None,
    };
    let (account, source, destination, event) = database
        .with(|connection| {
            let account =
                crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)?;
            repository::sync_external(
                connection,
                &account.id,
                vec![calendar("from"), calendar("to"), calendar("third")],
            )?;
            let id_of = |name: &str| -> crate::database::Result<String> {
                Ok(connection.query_row(
                    "SELECT id FROM calendars WHERE provider_calendar_id = ?1",
                    [name],
                    |row| row.get(0),
                )?)
            };
            let (source, destination) = (id_of("from")?, id_of("to")?);
            let event = Uuid::new_v4().to_string();
            connection.execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, ?2, 'Planning', 0, '2026-12-14T09:00:00.000Z', '2026-12-14T10:00:00.000Z', 'now', 'now')",
                rusqlite::params![event, source],
            )?;
            connection.execute(
                "INSERT INTO external_event_links (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'one', ?6)",
                rusqlite::params![Uuid::new_v4().to_string(), event, account.id, source, EVENT, payload],
            )?;
            Ok((account.id, source, destination, event))
        })
        .unwrap();
    Fixture {
        database,
        engine,
        account,
        source,
        destination,
        event,
        seen,
        bodies,
        replies,
        address: format!("http://{address}/calendar/v3/"),
        directory,
    }
}

impl Fixture {
    pub fn api(&self) -> GoogleApi {
        google_api(&self.address)
    }

    pub fn reply(&self, method: &'static str, path: &str, status: u16, body: &str) {
        self.replies
            .lock()
            .unwrap()
            .insert(0, (method, path.to_owned(), status, body.to_owned()));
    }

    pub fn request_move(&self) -> crate::database::Result<()> {
        self.save("Planning", &self.destination)
    }

    pub fn save(&self, title: &str, calendar: &str) -> crate::database::Result<()> {
        let input = EventInput {
            title: title.to_owned(),
            starts_at: "2026-12-14T09:00:00.000Z".to_owned(),
            ends_at: "2026-12-14T10:00:00.000Z".to_owned(),
            calendar_id: Some(calendar.to_owned()),
            ..EventInput::default()
        };
        self.database
            .with(|connection| crate::events::repository::update(connection, &self.event, input))
            .map(|_| ())
    }

    pub fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    pub fn execute(&self, sql: &str) {
        self.database
            .with(|connection| Ok(connection.execute_batch(sql)?))
            .unwrap();
    }

    pub(super) fn moves(&self) -> Vec<String> {
        self.seen
            .lock()
            .unwrap()
            .iter()
            .filter(|(method, url)| method == "POST" && url.contains("/move"))
            .map(|(_, url)| url.clone())
            .collect()
    }
}
