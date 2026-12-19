use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::json;
use tiny_http::{Method, Response, Server};
use uuid::Uuid;

use super::engine::SyncEngine;
use crate::calendars::model::{AccessLevel, ExternalCalendar};
use crate::calendars::repository;
use crate::database::Database;
use crate::events::model::EventInput;
use crate::providers::google::GoogleApi;

pub(super) const EVENT: &str = "0123456789abcdef0123456789abcdef";
pub(super) const LINK: &str = r#"{"iCalUID":"uid","eventType":"default"}"#;
pub(super) const EVENTS: &str = "SELECT count(*) FROM events WHERE deleted_at IS NULL";

type Replies = Arc<Mutex<Vec<(&'static str, String, u16, String)>>>;

pub(super) struct Fixture {
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) account: String,
    pub(super) source: String,
    pub(super) destination: String,
    pub(super) event: String,
    pub(super) seen: Arc<Mutex<Vec<(String, String)>>>,
    pub(super) bodies: Arc<Mutex<Vec<String>>>,
    replies: Replies,
    address: String,
    pub(super) directory: std::path::PathBuf,
}

pub(super) fn remote(uid: &str) -> serde_json::Value {
    json!({"kind": "calendar#event", "id": EVENT, "iCalUID": uid, "etag": "\"moved\"",
        "status": "confirmed", "eventType": "default", "summary": "Planning",
        "creator": {"email": "p@example.com"}, "organizer": {"email": "to", "self": true},
        "start": {"dateTime": "2026-12-14T09:00:00Z", "timeZone": "Europe/Prague"},
        "end": {"dateTime": "2026-12-14T10:00:00Z", "timeZone": "Europe/Prague"}})
}

fn answer(method: &Method, path: &str, move_status: u16) -> (u16, String) {
    let listing = |items: serde_json::Value| json!({"items": items, "nextSyncToken": "t"});
    let event = |calendar: &str| format!("/calendars/{calendar}/events/{EVENT}");
    let is_event = |calendar: &str| path.ends_with(&event(calendar));
    if *method == Method::Post && path.ends_with(&format!("{}/move", event("from"))) {
        (move_status, remote("uid").to_string())
    } else if (*method == Method::Patch || *method == Method::Get)
        && (is_event("from") || is_event("to"))
    {
        (200, remote("uid").to_string())
    } else if *method == Method::Get && path.ends_with("/calendars/to/events") {
        (200, listing(json!([remote("uid")])).to_string())
    } else if *method == Method::Get && path.ends_with("/calendars/from/events") {
        (
            200,
            listing(json!([{"id": EVENT, "status": "cancelled"}])).to_string(),
        )
    } else if *method == Method::Get && path.ends_with("/calendars/third/events") {
        (200, listing(json!([])).to_string())
    } else {
        (400, "{}".to_owned())
    }
}

fn google_api(address: &str) -> GoogleApi {
    GoogleApi::with_base_url(address, false).unwrap()
}

pub(super) fn fixture(move_status: u16, payload: &str) -> Fixture {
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
    pub(super) fn api(&self) -> GoogleApi {
        google_api(&self.address)
    }

    pub(super) fn reply(&self, method: &'static str, path: &str, status: u16, body: &str) {
        self.replies
            .lock()
            .unwrap()
            .insert(0, (method, path.to_owned(), status, body.to_owned()));
    }

    pub(super) fn request_move(&self) -> crate::database::Result<()> {
        self.save("Planning", &self.destination)
    }

    pub(super) fn save(&self, title: &str, calendar: &str) -> crate::database::Result<()> {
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

    pub(super) fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    pub(super) fn placement(&self) -> (String, String, i64) {
        self.database
            .with(|connection| {
                Ok(connection.query_row(
                    "SELECT e.calendar_id, l.calendar_id, (SELECT count(*) FROM sync_outbox)
                     FROM events e JOIN external_event_links l ON l.event_id = e.id WHERE e.id = ?1",
                    [&self.event],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )?)
            })
            .unwrap()
    }

    pub(super) fn count(&self, sql: &str) -> i64 {
        self.database
            .with(|connection| Ok(connection.query_row(sql, [], |row| row.get(0))?))
            .unwrap()
    }

    pub(super) fn execute(&self, sql: &str) {
        self.database
            .with(|connection| Ok(connection.execute_batch(sql)?))
            .unwrap();
    }

    pub(super) fn sent(&self, wanted: &str) -> bool {
        self.seen
            .lock()
            .unwrap()
            .iter()
            .any(|(method, _)| method == wanted)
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

#[test]
fn a_google_event_moves_through_the_provider_and_keeps_its_identity() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    assert_eq!(
        fixture.placement().0,
        fixture.source,
        "not moved before the provider agrees"
    );
    fixture.sync();
    let moves = fixture.moves();
    assert_eq!(moves.len(), 1);
    assert!(moves[0].contains("/calendars/from/events/"));
    assert!(moves[0].contains("destination=to"));
    let (event, link, queued) = fixture.placement();
    assert_eq!(
        (event, link, queued),
        (fixture.destination.clone(), fixture.destination.clone(), 0)
    );
    fixture.sync();
    assert_eq!(
        fixture.moves().len(),
        1,
        "a completed move is never repeated"
    );
}

#[test]
fn a_failed_move_stays_queued_and_the_event_stays_in_its_source_calendar() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    let (event, link, queued) = fixture.placement();
    assert_eq!(
        (event, link),
        (fixture.source.clone(), fixture.source.clone())
    );
    assert!(queued >= 1);
}

#[test]
fn events_with_guests_recurrence_or_other_accounts_are_not_moved() {
    for payload in [
        r#"{"attendees":[{"email":"a@example.com"}]}"#,
        r#"{"recurringEventId":"series"}"#,
        r#"{"eventType":"outOfOffice"}"#,
    ] {
        let fixture = fixture(200, payload);
        assert!(fixture.request_move().is_err(), "{payload}");
        assert_eq!(fixture.placement().2, 0);
    }
}

#[test]
fn a_calendar_only_move_sends_no_update_and_an_edit_goes_first() {
    let alone = fixture(200, LINK);
    alone.request_move().unwrap();
    alone.sync();
    assert!(!alone.sent("PATCH"));

    let edited = fixture(200, LINK);
    edited.save("Renamed", &edited.destination).unwrap();
    edited.sync();
    let methods: Vec<String> = edited
        .seen
        .lock()
        .unwrap()
        .iter()
        .filter(|(method, _)| method != "GET")
        .map(|(method, _)| method.clone())
        .collect();
    assert_eq!(methods, ["PATCH", "POST"]);
}

#[test]
fn repeating_a_move_is_quiet_and_another_destination_waits() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.request_move().unwrap();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
    let third = fixture
        .database
        .with(|connection| {
            Ok(connection.query_row(
                "SELECT id FROM calendars WHERE provider_calendar_id = 'third'",
                [],
                |row| row.get::<_, String>(0),
            )?)
        })
        .unwrap();
    let refused = fixture.save("Planning", &third).unwrap_err();
    assert!(format!("{refused:?}").contains("Calendar change pending."));
}

#[test]
fn a_move_recorded_as_a_conflict_recovers_during_automatic_sync() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture.execute(
        "UPDATE sync_outbox SET status = 'conflict';
         INSERT INTO sync_conflicts (id, account_id, calendar_id, event_id, local_value,
         remote_value, remote_etag, created_at, updated_at)
         SELECT '00000000-0000-0000-0000-000000000001', account_id, calendar_id, event_id, '{}', '{}', 'one', 'now', 'now'
         FROM sync_outbox",
    );
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn a_move_google_already_applied_completes_from_the_destination() {
    let fixture = fixture(404, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.destination);
    assert_eq!(fixture.count(EVENTS), 1);
}

#[test]
fn a_different_event_with_the_same_id_is_not_adopted() {
    let fixture = fixture(404, r#"{"iCalUID":"other","eventType":"default"}"#);
    fixture.request_move().unwrap();
    fixture.sync();
    assert_eq!(fixture.placement().0, fixture.source);
    assert_eq!(
        fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'failed'"),
        1
    );
}

#[test]
fn syncing_both_calendars_during_an_unfinished_move_keeps_one_event() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    fixture.sync();
    fixture.sync();
    assert_eq!(fixture.count(EVENTS), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
}

#[test]
fn a_calendar_gone_from_google_becomes_read_only_and_keeps_pending_changes() {
    let fixture = fixture(200, LINK);
    fixture.request_move().unwrap();
    fixture
        .database
        .with(|connection| {
            let remaining = ExternalCalendar {
                provider_calendar_id: "from".to_owned(),
                name: "from".to_owned(),
                access_level: AccessLevel::Writer,
                color: None,
                rename_scope: None,
            };
            repository::sync_external(connection, &fixture.account, vec![remaining])
        })
        .unwrap();
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM calendars WHERE provider_calendar_id = 'to'
             AND access_level = 'reader' AND sync_enabled = 0"
        ),
        1
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);
}

#[test]
fn an_unfinished_move_reports_its_destination() {
    let fixture = fixture(500, LINK);
    fixture.request_move().unwrap();
    let listed = fixture
        .database
        .with(crate::events::repository::list)
        .unwrap();
    assert_eq!(
        listed[0].moving_to.as_deref(),
        Some(fixture.destination.as_str())
    );
}
