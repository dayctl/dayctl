use super::fake_provider::*;
use super::fixtures::*;
use super::*;
use crate::calendars::model::{AccessLevel, Calendar, CalendarUpdate, RenameScope};
use crate::calendars::repository;
use crate::database::Database;

struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) remote: Arc<FakeResolver>,
    pub(super) account: String,
}

fn fixture(error: Option<ProviderErrorKind>) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let (account, _) = add_caldav_calendar(&database, "https://dav.example");
    let remote = Arc::new(FakeResolver::new(ProviderId::Caldav));
    *remote.provider.calendars.lock().unwrap() = vec![ProviderCalendar {
        provider_calendar_id: "remote-calendar".into(),
        name: "Team".into(),
        access_level: AccessLevel::Writer,
        color: None,
        rename_scope: Some(RenameScope::Shared),
    }];
    *remote.provider.rename_error.lock().unwrap() = error;
    let engine =
        SyncEngine::with_resolver(database.clone(), remote.clone()).with_metadata_refresh();
    engine.sync_account(&account).unwrap();
    Fixture {
        _temp: temp,
        database,
        engine,
        remote,
        account,
    }
}

impl Fixture {
    fn sync(&self) {
        self.engine.sync_account(&self.account).unwrap();
    }

    fn calendar(&self) -> Calendar {
        self.database
            .with(repository::list)
            .unwrap()
            .into_iter()
            .find(|calendar| calendar.account_id.is_some())
            .unwrap()
    }

    fn rename(&self, name: &str) {
        let update = CalendarUpdate {
            id: self.calendar().id,
            name: Some(name.into()),
            color: None,
            visible: None,
            is_default: None,
        };
        self.database
            .with(|connection| repository::update_presentation(connection, update))
            .unwrap();
    }
}

#[test]
fn a_rename_is_sent_once_and_survives_refresh() {
    let fixture = fixture(None);
    fixture.rename("Crew");
    assert!(fixture.calendar().rename_pending);
    fixture.sync();
    fixture.sync();

    assert_eq!(
        fixture.remote.calls("rename"),
        ["rename remote-calendar Crew"]
    );
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Crew");
    assert!(!calendar.rename_pending);
}

#[test]
fn a_refused_rename_returns_to_the_confirmed_name() {
    let fixture = fixture(Some(ProviderErrorKind::Permission));
    fixture.rename("Crew");
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Team");
    assert!(!calendar.rename_pending);
    assert!(calendar.rename_failed);
}

#[test]
fn a_failed_request_keeps_the_rename_pending_over_a_stale_remote_name() {
    let fixture = fixture(Some(ProviderErrorKind::TemporarilyUnavailable));
    fixture.rename("Crew");
    fixture.sync();
    fixture.sync();
    let calendar = fixture.calendar();
    assert_eq!(calendar.name, "Crew");
    assert!(calendar.rename_pending);
    assert!(!calendar.rename_failed);
}
