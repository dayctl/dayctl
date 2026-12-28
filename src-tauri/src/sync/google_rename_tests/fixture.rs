use super::super::engine::SyncEngine;
use crate::calendars::model::{AccessLevel, ExternalCalendar, RenameScope};
use crate::calendars::repository;
use crate::database::Database;
use crate::providers::google::GoogleApi;
use serde_json::Value;
use std::sync::{Arc, Mutex};
use std::thread;
use tiny_http::{Method, Response, Server};
use uuid::Uuid;

pub(super) type Seen = Arc<Mutex<Vec<(String, String, String)>>>;

pub(super) struct Remote {
    api: GoogleApi,
    seen: Seen,
    _worker: thread::JoinHandle<()>,
}

pub(super) fn remote(list: &'static str, patch_status: u16) -> Remote {
    let server = Server::http("127.0.0.1:0").unwrap();
    let address = server.server_addr().to_ip().unwrap();
    let seen: Seen = Arc::default();
    let recorded = Arc::clone(&seen);
    let worker = thread::spawn(move || {
        while let Ok(Some(mut request)) = server.recv_timeout(std::time::Duration::from_secs(3)) {
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let url = request.url().to_owned();
            let method = request.method().to_string();
            recorded.lock().unwrap().push((method, url.clone(), body));
            let path = url.split('?').next().unwrap_or_default();
            let response = if request.method() == &Method::Patch {
                Response::from_string("{}").with_status_code(patch_status)
            } else if path.ends_with("/calendarList") {
                Response::from_string(list).with_status_code(200)
            } else {
                Response::from_string(r#"{"items":[],"nextSyncToken":"t"}"#).with_status_code(200)
            };
            request.respond(response).unwrap();
        }
    });
    Remote {
        api: GoogleApi::with_base_url(&format!("http://{address}/calendar/v3/"), false).unwrap(),
        seen,
        _worker: worker,
    }
}

pub(super) struct Fixture {
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) account: String,
    pub(super) remote: Remote,
    _directory: std::path::PathBuf,
}

pub(super) fn fixture(
    list: &'static str,
    access: AccessLevel,
    scope: RenameScope,
    patch: u16,
) -> Fixture {
    let directory = std::env::temp_dir().join(format!("dayctl-rename-{}", Uuid::new_v4()));
    let database = Arc::new(Database::new(directory.join("calendar.sqlite3")));
    let remote = remote(list, patch);
    let account = database
        .with(|connection| {
            let account =
                crate::accounts::repository::upsert_google(connection, "s", "p@example.com", None)?;
            repository::sync_external(
                connection,
                &account.id,
                vec![ExternalCalendar {
                    provider_calendar_id: "team".into(),
                    name: "Team".into(),
                    access_level: access,
                    color: None,
                    rename_scope: Some(scope),
                }],
            )?;
            Ok(account.id)
        })
        .unwrap();
    let engine = SyncEngine::with_api(database.clone(), remote.api.clone()).with_metadata_refresh();
    Fixture {
        database,
        engine,
        account,
        remote,
        _directory: directory,
    }
}

impl Fixture {
    pub(super) fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    pub(super) fn calendar(&self) -> crate::calendars::model::Calendar {
        self.database
            .with(repository::list)
            .unwrap()
            .into_iter()
            .find(|calendar| calendar.account_id.is_some())
            .unwrap()
    }

    pub(super) fn rename(&self, name: &str) -> crate::database::Result<()> {
        let id = self.calendar().id;
        self.database.with(|connection| {
            repository::update_presentation(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id,
                    name: Some(name.into()),
                    color: None,
                    visible: None,
                    is_default: None,
                },
            )
            .map(|_| ())
        })
    }

    pub(super) fn patches(&self) -> Vec<(String, Value)> {
        self.remote
            .seen
            .lock()
            .unwrap()
            .iter()
            .filter(|(method, _, _)| method == "PATCH")
            .map(|(_, url, body)| (url.clone(), serde_json::from_str(body).unwrap()))
            .collect()
    }
}
