use super::super::fixtures::*;
use super::super::*;
use super::Log;
use crate::database::Database;
use crate::providers::google::GoogleApi;
use serde_json::Value;

pub(super) struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) account: String,
    pub(super) calendar: String,
    pub(super) log: Log,
}

pub(super) fn fixture() -> Fixture {
    let log: Log = Arc::default();
    let server = Server::http("127.0.0.1:0").unwrap();
    let base = format!("http://{}/", server.server_addr());
    let seen = log.clone();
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
            let answer = if url.contains("/acl") {
                json!({ "items": [
                    { "id": "user:user@example.test", "role": "owner",
                      "scope": { "type": "user", "value": "user@example.test" } },
                    { "id": "user:bob@example.test", "role": "reader",
                      "scope": { "type": "user", "value": "bob@example.test" } },
                    { "id": "default", "role": "none", "scope": { "type": "default" } },
                ] })
            } else {
                json!({ "items": [], "nextSyncToken": "next" })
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
        log,
    }
}
