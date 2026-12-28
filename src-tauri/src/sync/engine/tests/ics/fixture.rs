use super::super::fixtures::*;
use super::super::*;
use crate::database::Database;
use crate::providers::caldav::test_server::{Reply, Server as FeedServer};
use crate::providers::ics::IcsProvider;

pub(super) struct Resolver(IcsProvider);

impl ProviderResolver for Resolver {
    fn resolve(
        &self,
        _identity: &ProviderAccountIdentity,
    ) -> Result<&dyn CalendarProvider, ProviderError> {
        Ok(&self.0)
    }
}

pub(super) struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<Database>,
    pub(super) engine: SyncEngine,
    pub(super) server: FeedServer,
    pub(super) account: String,
    secret: String,
}

pub(super) fn fixture(replies: Vec<Reply>, always_refresh: bool) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(Database::new(temp.path()));
    let server = FeedServer::start(replies);
    let (account, calendar) = add_calendar(&database, ProviderId::Ics, "");
    database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET access_level = 'reader', rename_scope = 'personal' WHERE id = ?1",
                [&calendar],
            )?;
            Ok(())
        })
        .unwrap();
    let secret =
        json!({ "url": format!("http://127.0.0.1:{}/feed.ics?token=hidden", server.port) })
            .to_string();
    let engine = SyncEngine::with_resolver(
        database.clone(),
        Arc::new(Resolver(IcsProvider::loopback())),
    );
    Fixture {
        _temp: temp,
        database,
        engine: if always_refresh {
            engine.with_metadata_refresh()
        } else {
            engine
        },
        server,
        account,
        secret,
    }
}

impl Fixture {
    pub(super) fn sync(&self) -> crate::sync::engine::SyncReport {
        self.database
            .with(|connection| {
                connection.execute("UPDATE calendar_sync_state SET retry_after = NULL", [])?;
                Ok(())
            })
            .unwrap();
        self.engine
            .sync_account_with_credential(&self.account, &self.secret)
            .unwrap()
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

    pub(super) fn text(&self, query: &str) -> Option<String> {
        self.database
            .with(|connection| {
                connection
                    .query_row(query, [], |row| row.get(0))
                    .map_err(Into::into)
            })
            .unwrap()
    }
}
