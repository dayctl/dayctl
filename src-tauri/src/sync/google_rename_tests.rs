use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::Value;
use tiny_http::{Method, Response, Server};
use uuid::Uuid;

use super::engine::SyncEngine;
use crate::calendars::model::{AccessLevel, ExternalCalendar, RenameScope};
use crate::calendars::repository;
use crate::database::Database;
use crate::providers::google::GoogleApi;

type Seen = Arc<Mutex<Vec<(String, String, String)>>>;

struct Remote {
    api: GoogleApi,
    seen: Seen,
    _worker: thread::JoinHandle<()>,
}

fn remote(list: &'static str, patch_status: u16) -> Remote {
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

struct Fixture {
    database: Arc<Database>,
    engine: SyncEngine,
    account: String,
    remote: Remote,
    _directory: std::path::PathBuf,
}

fn fixture(list: &'static str, access: AccessLevel, scope: RenameScope, patch: u16) -> Fixture {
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
    fn sync(&self) {
        self.engine
            .sync_account_with_credential(&self.account, "token")
            .unwrap();
    }

    fn calendar(&self) -> crate::calendars::model::Calendar {
        self.database
            .with(repository::list)
            .unwrap()
            .into_iter()
            .find(|calendar| calendar.account_id.is_some())
            .unwrap()
    }

    fn rename(&self, name: &str) -> crate::database::Result<()> {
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

    fn patches(&self) -> Vec<(String, Value)> {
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

const OWNER: &str = r#"{"items":[{"id":"team","summary":"Team","accessRole":"owner"}]}"#;
const RENAMED: &str = r#"{"items":[{"id":"team","summary":"Team (remote)","accessRole":"owner"}]}"#;
const CREW: &str = r#"{"items":[{"id":"team","summary":"Crew","accessRole":"owner"}]}"#;
const PERSONAL: &str =
    r#"{"items":[{"id":"team","summary":"Team","summaryOverride":"Mine","accessRole":"reader"}]}"#;

#[test]
fn a_rename_made_in_google_reaches_the_calendar_on_sync() {
    let fixture = fixture(RENAMED, AccessLevel::Owner, RenameScope::Shared, 200);
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Team (remote)");
    assert!(!calendar.rename_pending);
    assert!(fixture.patches().is_empty());
}

#[test]
fn a_personal_display_name_wins_over_the_shared_name() {
    let fixture = fixture(PERSONAL, AccessLevel::Reader, RenameScope::Personal, 200);
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Mine");
    assert_eq!(calendar.rename_scope, Some(RenameScope::Personal));
}

#[test]
fn renaming_an_owned_calendar_patches_its_shared_name_and_survives_refresh() {
    let fixture = fixture(CREW, AccessLevel::Owner, RenameScope::Shared, 200);
    fixture.rename("Crew").unwrap();
    assert!(fixture.calendar().rename_pending);
    fixture.sync();
    let patches = fixture.patches();
    assert_eq!(patches.len(), 1);
    assert!(patches[0].0.contains("/calendars/team"));
    assert_eq!(patches[0].1["summary"], "Crew");
    let calendar = fixture.calendar();
    assert!(!calendar.rename_pending);
    assert_eq!(calendar.name, "Crew");
}

#[test]
fn renaming_a_shared_calendar_patches_only_the_personal_name() {
    let fixture = fixture(PERSONAL, AccessLevel::Reader, RenameScope::Personal, 200);
    fixture.rename("Mine too").unwrap();
    fixture.sync();
    let patches = fixture.patches();
    assert_eq!(patches.len(), 1);
    assert!(patches[0].0.contains("/users/me/calendarList/team"));
    assert_eq!(patches[0].1["summaryOverride"], "Mine too");
}

#[test]
fn a_refused_rename_returns_to_the_confirmed_name() {
    let fixture = fixture(OWNER, AccessLevel::Owner, RenameScope::Shared, 403);
    fixture.rename("Crew").unwrap();
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Team");
    assert!(!calendar.rename_pending);
    assert!(calendar.rename_failed);
}

#[test]
fn a_failed_request_keeps_the_rename_pending_for_the_next_sync() {
    let fixture = fixture(OWNER, AccessLevel::Owner, RenameScope::Shared, 503);
    fixture.rename("Crew").unwrap();
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Crew");
    assert!(calendar.rename_pending);
    assert!(!calendar.rename_failed);
}

#[test]
fn read_only_shared_calendars_and_local_calendars_cannot_be_renamed() {
    let shared = fixture(OWNER, AccessLevel::Reader, RenameScope::Shared, 200);
    assert!(shared.rename("Nope").is_err());
    let local = shared.database.with(repository::list).unwrap();
    let local = local
        .iter()
        .find(|calendar| calendar.account_id.is_none())
        .unwrap();
    let id = local.id.clone();
    assert!(
        shared
            .database
            .with(|connection| {
                repository::update_presentation(
                    connection,
                    crate::calendars::model::CalendarUpdate {
                        id,
                        name: Some("Nope".into()),
                        color: None,
                        visible: None,
                        is_default: None,
                    },
                )
                .map(|_| ())
            })
            .is_err()
    );
}

#[test]
fn a_pending_rename_is_not_overwritten_by_a_stale_remote_name() {
    let fixture = fixture(OWNER, AccessLevel::Owner, RenameScope::Shared, 503);
    fixture.rename("Crew").unwrap();
    fixture.sync();
    fixture.sync();
    assert_eq!(fixture.calendar().name, "Crew");
}
