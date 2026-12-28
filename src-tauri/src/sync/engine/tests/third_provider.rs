mod contract;

use super::fake_provider::*;
use super::fixtures::*;
use super::*;
use crate::accounts::disconnect::{DisconnectOperation, DisconnectStage};
use crate::calendars::model::AccessLevel;
use crate::database::{Database, Error, Result};
use crate::events::{model::Event, repository as events};

struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) remote: Arc<FakeResolver>,
    pub(super) account: String,
    pub(super) calendar: String,
}

fn fixture(adjust: impl FnOnce(&mut FakeProvider)) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let (account, calendar) = add_calendar(&database, ProviderId::Outlook, "https://dav.example");
    let mut remote = FakeResolver::new(ProviderId::Outlook);
    adjust(&mut remote.provider);
    let remote = Arc::new(remote);
    let engine =
        SyncEngine::with_resolver(database.clone(), remote.clone()).with_metadata_refresh();
    Fixture {
        _temp: temp,
        database,
        engine,
        remote,
        account,
        calendar,
    }
}

impl Fixture {
    fn sync(&self) -> crate::sync::engine::SyncReport {
        self.engine.sync_account(&self.account).unwrap()
    }

    fn events(&self) -> Vec<Event> {
        let mut events = self.database.with(events::list).unwrap();
        events.sort_by(|a, b| a.content.starts_at.cmp(&b.content.starts_at));
        events
    }

    fn retitle(&self, event: &Event, title: &str) -> Result<Event> {
        self.database.with(|connection| {
            events::update(
                connection,
                &event.id,
                EventInput {
                    title: title.into(),
                    ..event.content.clone()
                },
            )
        })
    }

    fn count(&self, table: &str) -> i64 {
        self.database
            .with(|connection| {
                connection
                    .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                        row.get(0)
                    })
                    .map_err(Into::into)
            })
            .unwrap()
    }

    fn disconnect(&self, discard: Option<u32>) -> Result<(bool, bool)> {
        let operation = DisconnectOperation::new("operation".into());
        assert!(operation.stage(DisconnectStage::PreparingDisconnect));
        self.engine
            .disconnect_account(&self.account, &operation, discard, |_| {})
    }
}

fn found(id: &str, access_level: AccessLevel) -> ProviderCalendar {
    ProviderCalendar {
        provider_calendar_id: id.into(),
        name: id.into(),
        access_level,
        color: None,
        rename_scope: None,
    }
}
