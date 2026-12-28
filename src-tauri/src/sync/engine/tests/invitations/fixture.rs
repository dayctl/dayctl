use super::super::fixtures::*;
use super::super::*;
use super::Log;
use crate::database::Database;
use crate::events::invitations::{self, Invitation};
use crate::providers::InvitationResponse;
use crate::providers::google::GoogleApi;
use serde_json::Value;
use std::sync::Mutex;

pub(super) struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) account: String,
    pub(super) calendar: String,
    pub(super) remote: Arc<Mutex<Value>>,
    pub(super) log: Log,
}

pub(super) fn fixture() -> Fixture {
    let remote = Arc::new(Mutex::new(json!({
        "id": "meeting", "etag": "\"1\"", "status": "confirmed", "summary": "Review",
        "start": { "dateTime": "2026-12-17T09:00:00Z" },
        "end": { "dateTime": "2026-12-17T10:00:00Z" },
        "organizer": { "email": "ada@example.test", "displayName": "Ada" },
        "hangoutLink": "https://meet.example.test/abc",
        "attendees": [
            { "email": "me@example.test", "self": true, "responseStatus": "needsAction", "comment": "kept" },
            { "email": "room@example.test", "resource": true, "responseStatus": "accepted" },
            { "email": "bob@example.test", "optional": true, "responseStatus": "declined" },
        ],
    })));
    let log: Log = Arc::default();
    let server = Server::http("127.0.0.1:0").unwrap();
    let base = format!("http://{}/", server.server_addr());
    let (state, seen) = (remote.clone(), log.clone());
    thread::spawn(move || {
        for mut request in server.incoming_requests() {
            let mut body = String::new();
            request.as_reader().read_to_string(&mut body).unwrap();
            let body: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
            let etag = request
                .headers()
                .iter()
                .find(|header| header.field.equiv("If-Match"))
                .map(|header| header.value.to_string())
                .unwrap_or_default();
            let method = request.method().to_string();
            let url = request.url().to_owned();
            seen.lock()
                .unwrap()
                .push((method.clone(), url.clone(), etag, body.clone()));
            let mut state = state.lock().unwrap();
            let answer = if url.contains("/acl") {
                json!({ "items": [
                    { "id": "user:user@example.test", "role": "owner",
                      "scope": { "type": "user", "value": "user@example.test" } },
                    { "id": "user:bob@example.test", "role": "reader",
                      "scope": { "type": "user", "value": "bob@example.test" } },
                    { "id": "default", "role": "none", "scope": { "type": "default" } },
                ] })
            } else if method == "PATCH" {
                state["attendees"][0]["responseStatus"] =
                    body["attendees"][0]["responseStatus"].clone();
                state["etag"] = "\"2\"".into();
                state.clone()
            } else if url.contains("/events/") {
                state.clone()
            } else {
                json!({ "items": [state.clone()], "nextSyncToken": "next" })
            };
            let _ = request.respond(Response::from_string(answer.to_string()));
        }
    });
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let (account, calendar) =
        add_google_calendar(&database, "subject", "user@example.test", "team");
    let engine = SyncEngine::with_api(
        database.clone(),
        GoogleApi::with_base_url(&base, false).unwrap(),
    );
    Fixture {
        _temp: temp,
        database,
        engine,
        account,
        calendar,
        remote,
        log,
    }
}

impl Fixture {
    pub(super) fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    fn event(&self) -> String {
        self.database
            .with(crate::events::repository::list)
            .unwrap()
            .remove(0)
            .id
    }

    pub(super) fn invitation(&self) -> Invitation {
        let id = self.event();
        self.database
            .with(|connection| invitations::get(connection, &id))
            .unwrap()
            .unwrap()
    }

    pub(super) fn respond(&self, response: InvitationResponse, notify: bool) {
        let id = self.event();
        self.database
            .with(|connection| invitations::respond(connection, &id, response, notify, false))
            .unwrap();
    }

    pub(super) fn patches(&self) -> Vec<(String, String, String, Value)> {
        let log = self.log.lock().unwrap();
        log.iter()
            .filter(|(method, ..)| method == "PATCH")
            .cloned()
            .collect()
    }
}
