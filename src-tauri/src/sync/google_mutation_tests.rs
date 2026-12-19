use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{Map, Value, json};
use tiny_http::{Method, Response, Server};
use uuid::Uuid;

use super::engine::SyncEngine;
use crate::database::Database;
use crate::events::model::{Event, EventInput};
use crate::events::repository;
use crate::providers::google::GoogleApi;

#[derive(Default)]
pub(super) struct Remote {
    pub(super) events: BTreeMap<String, Value>,
    pub(super) requests: Vec<String>,
    revision: u64,
    refuse: Option<u16>,
    pub(super) lose_responses: bool,
    pub(super) after_instances: Option<(String, usize, String, Value)>,
    instance_reads: BTreeMap<String, usize>,

    pub(super) interrupt: Option<(usize, bool)>,
    pub(super) expired_writes: usize,
    pub(super) after_read: Option<(String, Value)>,
}

pub(super) struct FakeGoogle {
    pub(super) remote: Arc<Mutex<Remote>>,
    server: Arc<Server>,
    worker: Option<thread::JoinHandle<()>>,
}

impl FakeGoogle {
    pub(super) fn start() -> Self {
        let server = Arc::new(Server::http("127.0.0.1:0").unwrap());
        let remote = Arc::new(Mutex::new(Remote::default()));
        let (listener, state) = (Arc::clone(&server), Arc::clone(&remote));
        let worker = thread::spawn(move || {
            for mut request in listener.incoming_requests() {
                let mut body = String::new();
                request.as_reader().read_to_string(&mut body).unwrap();
                let if_match = request
                    .headers()
                    .iter()
                    .find(|header| header.field.equiv("If-Match"))
                    .map(|header| header.value.to_string());
                let path = request.url().split('?').next().unwrap().to_owned();
                let id = path.split_once("/events/").map(|(_, id)| id.to_owned());
                let method = request.method().clone();
                let mut remote = state.lock().unwrap();

                let interrupted = match remote.interrupt {
                    Some((left, applied)) if method != Method::Get => {
                        remote.interrupt = left.checked_sub(1).map(|left| (left, applied));
                        (left == 0).then_some(applied)
                    }
                    _ => None,
                };
                if interrupted == Some(true) {
                    remote.handle(&method, id.as_deref(), if_match.as_deref(), &body);
                }
                let (mut status, reply) = if method != Method::Get && remote.expired_writes > 0 {
                    remote.expired_writes -= 1;
                    (401, json!({}))
                } else if interrupted.is_some() {
                    (500, json!({}))
                } else {
                    remote.handle(&method, id.as_deref(), if_match.as_deref(), &body)
                };
                if remote.lose_responses && method != Method::Get {
                    status = 500;
                }
                if method == Method::Get {
                    if let Some(series) = id.as_deref().and_then(|id| id.strip_suffix("/instances"))
                    {
                        remote.change_after_instances(series);
                    } else {
                        remote.change_after_read(id.as_deref());
                    }
                }
                drop(remote);
                let _ = request
                    .respond(Response::from_string(reply.to_string()).with_status_code(status));
            }
        });
        Self {
            remote,
            server,
            worker: Some(worker),
        }
    }

    pub(super) fn base(&self) -> String {
        format!("http://{}/calendar/v3/", self.server.server_addr())
    }

    pub(super) fn event(&self, id: &str) -> Value {
        self.remote.lock().unwrap().events[id].clone()
    }

    pub(super) fn seed(&self, mut event: Value) {
        let id = event["id"].as_str().unwrap().to_owned();
        if event.get("start").is_none() {
            event["start"] = json!({"dateTime": "2026-12-14T09:00:00Z"});
            event["end"] = json!({"dateTime": "2026-12-14T10:00:00Z"});
        }
        self.remote.lock().unwrap().store(&id, event);
    }

    pub(super) fn refuse(&self, status: Option<u16>) {
        self.remote.lock().unwrap().refuse = status;
    }

    pub(super) fn writes(&self) -> usize {
        let remote = self.remote.lock().unwrap();
        remote
            .requests
            .iter()
            .filter(|method| *method != "GET")
            .count()
    }

    pub(super) fn only_event(&self) -> Value {
        let remote = self.remote.lock().unwrap();
        assert_eq!(remote.events.len(), 1);
        remote.events.values().next().unwrap().clone()
    }
}

impl Drop for FakeGoogle {
    fn drop(&mut self) {
        self.server.unblock();
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl Remote {
    fn change_after_instances(&mut self, series: &str) {
        let count = self.instance_reads.entry(series.to_owned()).or_default();
        *count += 1;
        let Some((watched, after, event_id, patch)) = self.after_instances.take() else {
            return;
        };
        if watched != series || *count < after {
            self.after_instances = Some((watched, after, event_id, patch));
            return;
        }
        let Some(mut event) = self.events.get(&event_id).cloned() else {
            return;
        };
        merge(&mut event, &patch);
        self.store(&event_id, event);
    }

    fn handle(
        &mut self,
        method: &Method,
        id: Option<&str>,
        if_match: Option<&str>,
        body: &str,
    ) -> (u16, Value) {
        self.requests.push(method.to_string());
        let missing = (404, json!({}));
        if let Some(status) = self.refuse.filter(|_| *method != Method::Get) {
            return (status, json!({}));
        }
        match (method, id) {
            (Method::Get, None) => (
                200,
                json!({"items": self.events.values()
                    .filter(|event| event.get("recurrence").is_none())
                    .collect::<Vec<_>>(), "nextSyncToken": "next"}),
            ),
            (Method::Get, Some(id)) if id.ends_with("/instances") => {
                let series = id.trim_end_matches("/instances");
                (
                    200,
                    json!({"items": self.events.values()
                        .filter(|event| event["recurringEventId"] == series)
                        .collect::<Vec<_>>()}),
                )
            }
            (Method::Get, Some(id)) => self
                .events
                .get(id)
                .map_or(missing, |event| (200, event.clone())),
            (Method::Post, None) => {
                let mut event: Value = serde_json::from_str(body).unwrap();
                let id = event["id"].as_str().unwrap().to_owned();
                strip_nulls(event.as_object_mut().unwrap());
                if self.events.contains_key(&id) {
                    return (409, json!({}));
                }
                self.expand(&id, &event);
                self.store(&id, event)
            }
            (Method::Patch, Some(id)) => {
                let Some(mut event) = self.events.get(id).cloned() else {
                    return missing;
                };
                if if_match.is_some_and(|etag| event["etag"] != etag) {
                    return (412, json!({}));
                }
                merge(&mut event, &serde_json::from_str(body).unwrap());
                self.store(id, event)
            }
            (Method::Delete, Some(id)) => {
                let Some(event) = self.events.get(id) else {
                    return missing;
                };
                if if_match.is_some_and(|etag| event["etag"] != etag) {
                    return (412, json!({}));
                }

                let listed = event["recurringEventId"]
                    .as_str()
                    .is_some_and(|master| self.events.contains_key(master));
                if listed && let Some(event) = self.events.get_mut(id) {
                    event["status"] = json!("cancelled");
                    return (200, json!({}));
                }
                self.events.remove(id);

                self.events
                    .retain(|_, event| event["recurringEventId"] != id);
                (200, json!({}))
            }
            _ => missing,
        }
    }

    fn change_after_read(&mut self, read: Option<&str>) {
        let Some((id, patch)) = self.after_read.take() else {
            return;
        };
        if read != Some(id.as_str()) {
            self.after_read = Some((id, patch));
            return;
        }
        let mut event = self.events[&id].clone();
        merge(&mut event, &patch);
        self.store(&id, event);
    }

    fn expand(&mut self, id: &str, master: &Value) {
        let Some(lines) = master["recurrence"].as_array() else {
            return;
        };
        let rule = lines[0].as_str().unwrap();
        let count = rule
            .split(';')
            .find_map(|part| part.strip_prefix("COUNT="))
            .and_then(|count| count.parse::<i64>().ok());
        let (Some(count), Some(start)) = (count, master["start"]["dateTime"].as_str()) else {
            return;
        };
        let step = if rule.contains("WEEKLY") { 7 } else { 1 };
        let parse = |text: &str| chrono::DateTime::parse_from_rfc3339(text).unwrap().to_utc();
        let start = parse(start);
        let length = parse(master["end"]["dateTime"].as_str().unwrap()) - start;
        for index in 0..count {
            let at = start + chrono::Duration::days(index * step);
            let text = |at: chrono::DateTime<chrono::Utc>| {
                at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
            };
            let mut instance = master.clone();
            let object = instance.as_object_mut().unwrap();
            object.remove("recurrence");
            let instance_id = format!("{id}_{}", at.format("%Y%m%dT%H%M%SZ"));
            object.insert("id".into(), instance_id.clone().into());
            object.insert("recurringEventId".into(), id.into());
            object.insert("originalStartTime".into(), json!({"dateTime": text(at)}));
            object.insert("start".into(), json!({"dateTime": text(at)}));
            object.insert("end".into(), json!({"dateTime": text(at + length)}));
            self.store(&instance_id, instance);
        }
    }

    fn store(&mut self, id: &str, mut event: Value) -> (u16, Value) {
        for side in ["start", "end"] {
            if event[side].get("date").is_some() == event[side].get("dateTime").is_some() {
                return (400, json!({}));
            }
        }
        self.revision += 1;
        event["etag"] = json!(format!("\"{}\"", self.revision));
        event["status"] = json!("confirmed");
        self.events.insert(id.to_owned(), event.clone());
        (200, event)
    }
}

fn merge(target: &mut Value, patch: &Value) {
    let (Some(target), Some(patch)) = (target.as_object_mut(), patch.as_object()) else {
        return;
    };
    for (key, value) in patch {
        if value.is_null() {
            target.remove(key);
        } else if value.is_object() && target.get(key).is_some_and(Value::is_object) {
            merge(target.get_mut(key).unwrap(), value);
        } else {
            target.insert(key.clone(), value.clone());
        }
    }
}

fn strip_nulls(object: &mut Map<String, Value>) {
    object.retain(|_, value| !value.is_null());
    for value in object.values_mut() {
        if let Some(object) = value.as_object_mut() {
            strip_nulls(object);
        }
    }
}

pub(super) struct Fixture {
    directory: PathBuf,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) google: FakeGoogle,
    pub(super) account: String,
    pub(super) calendar: String,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.directory);
    }
}

impl Fixture {
    pub(super) fn new() -> Self {
        let google = FakeGoogle::start();
        let directory = std::env::temp_dir().join(format!("dayctl-mutation-{}", Uuid::new_v4()));
        let database = Arc::new(Database::new(directory.join("calendar.sqlite3")));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)
            })
            .unwrap()
            .id;
        let calendar = database
            .with(|connection| {
                crate::calendars::repository::sync_external(
                    connection,
                    &account,
                    vec![crate::calendars::model::ExternalCalendar {
                        rename_scope: None,
                        provider_calendar_id: "work".to_owned(),
                        name: "Work".to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    }],
                )?;
                Ok(connection.query_row(
                    "SELECT id FROM calendars WHERE source = 'google'",
                    [],
                    |row| row.get(0),
                )?)
            })
            .unwrap();
        let api = GoogleApi::with_base_url(&google.base(), false).unwrap();
        let engine = SyncEngine::with_api(Arc::clone(&database), api);
        Self {
            directory,
            database,
            engine,
            google,
            account,
            calendar,
        }
    }

    pub(super) fn database_path(&self) -> PathBuf {
        self.directory.join("calendar.sqlite3")
    }

    pub(super) fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    pub(super) fn create(&self, title: &str) -> Event {
        self.database
            .with(|connection| {
                repository::create(connection, input(Some(&self.calendar), title, 9))
            })
            .unwrap()
    }

    pub(super) fn update(&self, id: &str, content: EventInput) {
        self.database
            .with(|connection| repository::update(connection, id, content))
            .unwrap();
    }

    pub(super) fn delete(&self, id: &str) {
        self.database
            .with(|connection| repository::delete(connection, id))
            .unwrap();
    }

    pub(super) fn imported(&self, title: &str) -> Event {
        self.database
            .with(|connection| {
                Ok(repository::list(connection)?
                    .into_iter()
                    .find(|event| event.content.title == title)
                    .unwrap())
            })
            .unwrap()
    }

    pub(super) fn linked(&self, provider_id: &str) -> Event {
        self.database
            .with(|connection| {
                let id: String = connection.query_row(
                    "SELECT event_id FROM external_event_links WHERE provider_event_id = ?1",
                    [provider_id],
                    |row| row.get(0),
                )?;
                Ok(repository::list(connection)?
                    .into_iter()
                    .find(|event| event.id == id)
                    .unwrap())
            })
            .unwrap()
    }

    pub(super) fn execute(&self, sql: &str) {
        self.database
            .with(|connection| Ok(connection.execute(sql, [])?))
            .unwrap();
    }

    pub(super) fn count(&self, sql: &str) -> i64 {
        self.database
            .with(|connection| Ok(connection.query_row(sql, [], |row| row.get(0))?))
            .unwrap()
    }

    pub(super) fn assert_settled(&self) {
        assert_eq!(self.count("SELECT count(*) FROM sync_outbox"), 0, "outbox");
        assert_eq!(
            self.count("SELECT count(*) FROM sync_conflicts"),
            0,
            "conflicts"
        );
    }
}

pub(super) fn input(calendar: Option<&str>, title: &str, hour: u32) -> EventInput {
    EventInput {
        calendar_id: calendar.map(str::to_owned),
        title: title.to_owned(),
        starts_at: format!("2026-12-14T{hour:02}:00:00.000Z"),
        ends_at: format!("2026-12-14T{:02}:00:00.000Z", hour + 1),
        ..EventInput::default()
    }
}

pub(super) fn remote_id(event: &Event) -> String {
    Uuid::parse_str(&event.id).unwrap().simple().to_string()
}

#[test]
fn an_event_created_here_can_be_edited_after_it_synchronized() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.update(&event.id, input(None, "Edited", 11));
    fixture.sync();

    let remote = fixture.google.only_event();
    assert_eq!(remote["id"], remote_id(&event));
    assert_eq!(remote["summary"], "Edited");
    assert_eq!(remote["start"]["dateTime"], "2026-12-14T11:00:00.000Z");
    fixture.assert_settled();
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
}

#[test]
fn an_event_deleted_before_it_was_sent_is_removed_without_a_conflict() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.delete(&event.id);

    fixture.sync();

    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn a_timed_event_can_become_all_day_and_timed_again() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    let mut all_day = input(None, "Draft", 9);
    all_day.all_day = true;
    all_day.starts_at = "2026-12-14".to_owned();
    all_day.ends_at = "2026-12-15".to_owned();
    fixture.update(&event.id, all_day);
    fixture.sync();

    assert_eq!(fixture.google.only_event()["start"]["date"], "2026-12-14");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Draft", 9));
    fixture.sync();

    let remote = fixture.google.only_event();
    assert!(remote["start"].get("date").is_none());
    fixture.assert_settled();
}

fn queued_during_send(fixture: &Fixture, change: impl FnOnce()) {
    fixture.execute("UPDATE sync_outbox SET status = 'processing'");
    change();
    fixture.execute("UPDATE sync_outbox SET status = 'pending'");
}

#[test]
fn edits_queued_while_a_create_or_update_is_sending_apply_without_a_conflict() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    queued_during_send(&fixture, || {
        fixture.update(&event.id, input(None, "Second", 10));
    });
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Second");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Third", 10));
    queued_during_send(&fixture, || {
        fixture.update(&event.id, input(None, "Fourth", 11));
    });
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Fourth");
    fixture.assert_settled();
}

#[test]
fn an_imported_event_is_edited_in_place_and_keeps_fields_managed_by_google() {
    let fixture = Fixture::new();
    fixture.google.seed(
        json!({"id": "imported", "summary": "Sync", "organizer": {"self": true},
        "attendees": [{"email": "a@example.com"}], "colorId": "5"}),
    );
    fixture.sync();
    let event = fixture.imported("Sync");
    assert!(!event.read_only);

    let mut content = input(None, "Planning", 13);
    content.location = Some("Room".to_owned());
    content.description = Some("Agenda".to_owned());
    fixture.update(&event.id, content);
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.sync();

    let remote = fixture.google.only_event();
    assert_eq!(remote["id"], "imported");
    assert_eq!(remote["summary"], "Planning");
    assert_eq!(remote["location"], "Room");
    assert_eq!(remote["description"], "Agenda");
    assert_eq!(remote["colorId"], "5");
    assert_eq!(remote["attendees"][0]["email"], "a@example.com");
    assert_eq!(fixture.imported("Planning").id, event.id);
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
    fixture.assert_settled();

    fixture.delete(&event.id);
    fixture.sync();
    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn an_imported_event_with_a_lost_update_response_reconciles_without_a_creation_marker() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "imported", "summary": "Sync"}));
    fixture.sync();
    let event = fixture.imported("Sync");
    let mut local = event.content.clone();
    local.title = "Planning".to_owned();
    fixture.update(&event.id, local);
    fixture.google.remote.lock().unwrap().lose_responses = true;
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Planning");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.assert_settled();
}

#[test]
fn independent_google_field_changes_rebase_without_conflict() {
    let fixture = Fixture::new();
    fixture.google.seed(
        json!({"id": "imported", "iCalUID": "identity", "summary": "Sync", "location": "Home"}),
    );
    fixture.sync();
    let event = fixture.imported("Sync");
    let mut local = event.content.clone();
    local.title = "Planning".to_owned();
    fixture.update(&event.id, local);
    {
        let mut remote = fixture.google.remote.lock().unwrap();
        let event = remote.events.get_mut("imported").unwrap();
        event["location"] = json!("Office");
        event["etag"] = json!("\"remote-edit\"");
    }

    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.sync();

    let remote = fixture.google.event("imported");
    assert_eq!(remote["summary"], "Planning");
    assert_eq!(remote["location"], "Office");
    assert_eq!(
        fixture.imported("Planning").content.location.as_deref(),
        Some("Office")
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    fixture.assert_settled();
}

#[test]
fn editing_one_instance_of_a_recurring_event_leaves_the_others() {
    let fixture = Fixture::new();
    for (id, title) in [("series_1", "First"), ("series_2", "Second")] {
        fixture
            .google
            .seed(json!({"id": id, "summary": title, "recurringEventId": "series"}));
    }
    fixture.sync();

    let first = fixture.imported("First");
    fixture.update(&first.id, input(None, "Moved", 15));
    fixture.sync();
    assert_eq!(fixture.google.event("series_1")["summary"], "Moved");
    assert_eq!(
        fixture.google.event("series_1")["recurringEventId"],
        "series"
    );
    assert_eq!(fixture.google.event("series_2")["summary"], "Second");

    fixture.delete(&fixture.imported("Second").id);
    fixture.sync();
    assert_eq!(fixture.google.only_event()["id"], "series_1");
    fixture.assert_settled();
}

#[test]
fn read_only_calendars_and_other_calendars_are_refused() {
    let fixture = Fixture::new();
    fixture
        .google
        .seed(json!({"id": "one", "summary": "Shared"}));
    fixture.sync();
    let event = fixture.imported("Shared");
    let writes = fixture.google.writes();
    let update = |content: EventInput| {
        fixture
            .database
            .with(|connection| repository::update(connection, &event.id, content))
    };

    assert!(update(input(Some("local-personal"), "Moved", 9)).is_err());
    for level in ["reader", "freeBusyReader"] {
        fixture.execute(&format!(
            "UPDATE calendars SET access_level = '{level}' WHERE source = 'google'"
        ));
        assert!(update(input(None, "Changed", 9)).is_err());
        assert!(
            fixture
                .database
                .with(|connection| repository::delete(connection, &event.id))
                .is_err()
        );
    }

    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);
    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(fixture.imported("Shared").calendar_id, fixture.calendar);
}

#[test]
fn events_google_protects_cannot_be_changed_in_a_writable_calendar() {
    let fixture = Fixture::new();
    for event in [
        json!({"id": "invited", "summary": "Invited", "organizer": {"email": "o@example.com"}}),
        json!({"id": "locked", "summary": "Locked", "locked": true}),
        json!({"id": "birthday", "summary": "Birthday", "eventType": "birthday"}),
        json!({"id": "guests", "summary": "Guests", "guestsCanModify": true,
            "organizer": {"email": "o@example.com"}}),
    ] {
        fixture.google.seed(event);
    }
    fixture.sync();

    for title in ["Invited", "Locked", "Birthday"] {
        let event = fixture.imported(title);
        assert!(event.read_only, "{title}");
        let result = fixture.database.with(|connection| {
            repository::update(connection, &event.id, input(None, "Changed", 9))
        });
        assert!(result.is_err(), "{title}");
    }
    assert!(!fixture.imported("Guests").read_only);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 0);

    fixture.delete(&fixture.imported("Invited").id);
}

#[test]
fn a_temporary_failure_keeps_the_edit_and_sends_it_later() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(Some(500));
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();
    fixture.sync();
    assert_eq!(fixture.imported("Edited").id, event.id);
    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_outbox"), 1);

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();
}

#[test]
fn a_permission_rejected_edit_stays_local_as_an_actionable_failure() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(Some(403));
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();

    assert_eq!(fixture.imported("Edited").id, event.id);
    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);
    assert_eq!(
        fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'failed'"),
        1
    );
}

#[test]
fn a_rejected_create_is_sent_again_with_the_next_edit() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(400));
    let event = fixture.create("Draft");
    fixture.sync();

    fixture.google.refuse(None);
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();
}

#[test]
fn a_create_or_update_whose_response_was_lost_does_not_lose_or_conflict() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.update(&event.id, input(None, "Edited", 9));
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
    assert_eq!(fixture.google.only_event()["summary"], "Edited");
    fixture.assert_settled();

    fixture.update(&event.id, input(None, "Again", 9));
    fixture.google.seed(json!({"id": remote_id(&event), "summary": "Again",
        "start": {"dateTime": "2026-12-14T09:00:00Z"}, "end": {"dateTime": "2026-12-14T10:00:00Z"}}));
    fixture.sync();
    fixture.assert_settled();
}

#[test]
fn a_delete_waits_for_the_create_it_follows() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(500));
    let event = fixture.create("Draft");
    queued_during_send(&fixture, || fixture.delete(&event.id));
    fixture.sync();

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
    fixture.sync();

    assert!(fixture.google.remote.lock().unwrap().events.is_empty());
    fixture.assert_settled();
}

#[test]
fn a_create_whose_response_was_lost_is_not_imported_twice() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);

    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();

    assert_eq!(fixture.google.only_event()["id"], remote_id(&event));
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
    fixture.assert_settled();
}

#[test]
fn an_untitled_event_is_edited_without_gaining_a_title() {
    let fixture = Fixture::new();
    fixture.google.seed(json!({"id": "missing"}));
    fixture.google.seed(json!({"id": "empty", "summary": ""}));
    fixture
        .google
        .seed(json!({"id": "literal", "summary": "(No title)"}));
    fixture.sync();
    assert_eq!(
        fixture.count("SELECT count(*) FROM events WHERE title = ''"),
        2
    );

    for (id, summary) in [("missing", ""), ("empty", ""), ("literal", "(No title)")] {
        let event = fixture.linked(id);
        assert_eq!(event.content.title, summary, "{id}");
        let mut moved = input(None, &event.content.title, 13);
        fixture.update(&event.id, moved.clone());
        fixture.sync();
        moved.description = Some("Notes".to_owned());
        fixture.update(&event.id, moved);
        fixture.sync();

        let remote = fixture.google.event(id);
        assert_eq!(remote["summary"].as_str().unwrap_or_default(), summary);
        assert_eq!(remote["start"]["dateTime"], "2026-12-14T13:00:00.000Z");
        assert_eq!(remote["description"], "Notes");
    }
    fixture.assert_settled();

    let event = fixture.linked("missing");
    fixture.update(&event.id, input(None, "Named", 13));
    fixture.sync();
    assert_eq!(fixture.google.event("missing")["summary"], "Named");
    fixture.update(&event.id, input(None, "", 13));
    fixture.sync();
    assert_eq!(fixture.google.event("missing")["summary"], "");
    assert_eq!(fixture.linked("missing").content.title, "");
}

fn changed_before_confirmation(fixture: &Fixture) -> Event {
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    let mut remote = fixture.google.event(&remote_id(&event));
    remote["summary"] = json!("Changed in Google");
    fixture.google.seed(remote);
    event
}

fn retry(fixture: &Fixture) {
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();
}

#[test]
fn a_retried_create_never_overwrites_a_change_made_in_google() {
    let fixture = Fixture::new();
    let event = changed_before_confirmation(&fixture);
    fixture.update(&event.id, input(None, "Edited here", 9));
    let writes = fixture.google.writes();

    retry(&fixture);
    retry(&fixture);

    assert_eq!(fixture.google.writes(), writes);
    assert_eq!(
        fixture.google.event(&remote_id(&event))["summary"],
        "Changed in Google"
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
    assert_eq!(fixture.count("SELECT count(*) FROM events"), 1);
}

#[test]
fn a_delete_after_an_unconfirmed_create_does_not_remove_a_changed_event() {
    let fixture = Fixture::new();
    let event = changed_before_confirmation(&fixture);
    fixture.delete(&event.id);

    retry(&fixture);
    retry(&fixture);

    assert_eq!(
        fixture.google.event(&remote_id(&event))["summary"],
        "Changed in Google"
    );
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn later_edits_reach_an_unchanged_unconfirmed_create() {
    let fixture = Fixture::new();
    fixture.google.remote.lock().unwrap().lose_responses = true;
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.google.remote.lock().unwrap().lose_responses = false;
    fixture.update(&event.id, input(None, "Second", 9));
    fixture.update(&event.id, input(None, "Third", 11));

    retry(&fixture);

    assert_eq!(fixture.google.only_event()["summary"], "Third");
    fixture.assert_settled();
}

#[test]
fn an_event_that_only_shares_the_id_is_left_alone() {
    let fixture = Fixture::new();
    let event = fixture.create("Mine");
    fixture
        .google
        .seed(json!({"id": remote_id(&event), "summary": "Somebody else's"}));

    fixture.sync();

    assert_eq!(fixture.google.writes(), 0);
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 1);
}

#[test]
fn a_new_event_still_needs_a_title() {
    let fixture = Fixture::new();

    let created = fixture
        .database
        .with(|connection| repository::create(connection, input(Some(&fixture.calendar), " ", 9)));

    assert!(created.is_err());
}

#[test]
fn a_create_refused_as_a_duplicate_is_retried_rather_than_put_in_conflict() {
    let fixture = Fixture::new();
    fixture.google.refuse(Some(409));
    fixture.create("Draft");
    fixture.sync();
    assert_eq!(fixture.count("SELECT count(*) FROM sync_conflicts"), 0);

    fixture.google.refuse(None);
    fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    fixture.assert_settled();
}

#[test]
fn deleting_an_event_google_already_deleted_completes() {
    let fixture = Fixture::new();
    let event = fixture.create("Draft");
    fixture.sync();
    fixture.delete(&event.id);
    fixture.google.refuse(Some(410));

    fixture.sync();

    fixture.assert_settled();
}

#[test]
fn a_delete_refused_temporarily_stays_queued() {
    for status in [429, 503] {
        let fixture = Fixture::new();
        let event = fixture.create("Draft");
        fixture.sync();
        fixture.delete(&event.id);
        fixture.google.refuse(Some(status));
        fixture.sync();
        assert_eq!(
            fixture.count("SELECT count(*) FROM sync_outbox WHERE status = 'retry'"),
            1,
            "{status}"
        );

        fixture.google.refuse(None);
        fixture.execute("UPDATE sync_outbox SET retry_after = NULL");
        fixture.execute("UPDATE calendar_sync_state SET retry_after = NULL");
        fixture.sync();

        assert!(fixture.google.remote.lock().unwrap().events.is_empty());
        fixture.assert_settled();
    }
}

#[test]
fn signing_in_again_keeps_queued_changes_and_another_account_gets_none() {
    let fixture = Fixture::new();
    fixture.create("Draft");
    fixture.execute("UPDATE accounts SET status = 'revoked'");
    let sign_in = |subject: &str| {
        fixture
            .database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    subject,
                    "p@example.com",
                    None,
                )
            })
            .unwrap()
            .id
    };

    let other = sign_in("someone-else");
    assert_ne!(other, fixture.account);
    assert_eq!(
        fixture.count(
            "SELECT count(*) FROM sync_outbox WHERE account_id IN
             (SELECT id FROM accounts WHERE provider_subject = 'someone-else')"
        ),
        0
    );

    assert_eq!(sign_in("s"), fixture.account);
    fixture.sync();

    assert_eq!(fixture.google.only_event()["summary"], "Draft");
    fixture.assert_settled();
}
