use super::super::fixtures::*;
use super::super::*;
use super::Resolver;
use super::graph::{Graph, Handler, Keychain, Refresher};
use crate::accounts::token::TokenManager;
use crate::database::{Database, Result as Stored};
use crate::providers::outlook::{GraphApi, OutlookProvider};
use std::sync::Mutex;

pub(super) struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) graph: Graph,
    pub(super) account: String,
    pub(super) calendar: String,
}

pub(super) fn fixture(handler: Box<Handler>, writes: bool) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let (account, calendar) = add_calendar(&database, ProviderId::Outlook, "");
    let graph = Graph::start(handler);
    let tokens = TokenManager::new(
        Arc::new(Keychain(Mutex::new("refresh-1".into()))),
        Arc::new(Refresher),
    );
    let provider = OutlookProvider::with_api(
        GraphApi::with_base(&graph.base).unwrap(),
        Some(Arc::new(tokens)),
        writes,
    );
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)))
        .with_metadata_refresh();
    Fixture {
        _temp: temp,
        database,
        engine,
        graph,
        account,
        calendar,
    }
}

impl Fixture {
    pub(super) fn sync(&self) -> Stored<crate::sync::engine::SyncReport> {
        self.database.with(|connection| {
            connection.execute("UPDATE calendar_sync_state SET retry_after = NULL", [])?;
            connection.execute("UPDATE sync_outbox SET retry_after = NULL", [])?;
            Ok(())
        })?;
        self.engine.sync_account(&self.account)
    }

    pub(super) fn titles(&self) -> Vec<String> {
        let mut titles: Vec<_> = self
            .database
            .with(crate::events::repository::list)
            .unwrap()
            .into_iter()
            .map(|event| event.content.title)
            .collect();
        titles.sort();
        titles
    }
}
