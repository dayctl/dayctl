use super::super::fixtures::*;
use super::super::*;
use super::Resolver;
use super::server::{full, ics, resource, token};
use crate::providers::caldav::test_server::{Reply, Server as DavServer};
use crate::providers::caldav::{CalDavProvider, CalDavTransport};

pub(super) struct Fixture {
    _temp: TempDatabase,
    pub(super) database: Arc<crate::database::Database>,
    pub(super) engine: SyncEngine,
    pub(super) server: DavServer,
    pub(super) account_id: String,
    pub(super) calendar_id: String,
}

pub(super) fn fixture(replies: Vec<Reply>) -> Fixture {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let server = DavServer::start(replies);
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    let url = format!("http://127.0.0.1:{}/dav/cal/", server.port);
    database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET provider_calendar_id = ?2 WHERE id = ?1",
                rusqlite::params![calendar_id, url],
            )?;
            Ok(())
        })
        .unwrap();
    let provider = CalDavProvider {
        loopback: Some(CalDavTransport::loopback(server.port)),
        rediscover: false,
        scheduling: false,
    };
    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)));

    Fixture {
        _temp: temp,
        database,
        engine,
        server,
        account_id,
        calendar_id,
    }
}

impl Fixture {
    pub(super) fn sync(&self) -> crate::database::Result<crate::sync::engine::SyncReport> {
        self.engine
            .sync_account_with_credential(&self.account_id, "password")
    }

    pub(super) fn titles(&self) -> Vec<String> {
        self.database
            .with(|connection| {
                let mut statement = connection.prepare(
                    "SELECT title FROM events WHERE deleted_at IS NULL ORDER BY title, id",
                )?;
                let titles = statement
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                Ok(titles)
            })
            .unwrap()
    }

    pub(super) fn event_id(&self) -> String {
        self.database
            .with(|connection| {
                connection
                    .query_row("SELECT id FROM events", [], |row| row.get(0))
                    .map_err(Into::into)
            })
            .unwrap()
    }

    pub(super) fn count(&self, table: &str) -> i64 {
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

    pub(super) fn rename(&self, id: &str, title: &str) -> crate::database::Result<()> {
        self.database.with(|connection| {
            crate::events::repository::update(
                connection,
                id,
                EventInput {
                    calendar_id: None,
                    title: title.to_owned(),
                    all_day: false,
                    starts_at: "2026-12-17T09:00:00.000Z".to_owned(),
                    ends_at: "2026-12-17T10:00:00.000Z".to_owned(),
                    location: None,
                    description: None,
                },
            )
            .map(|_| ())
        })
    }
}

impl Fixture {
    pub(super) fn conflicted(replies: Vec<Reply>) -> Self {
        let body = ics("one", "One", "");
        let remote = ics("one", "Remote", "");
        let mut all = full("t1", &[("one.ics", "\"1\"", &body)]);
        all.extend([
            resource("\"9\"", &remote),
            resource("\"9\"", &remote),
            token("t1"),
        ]);
        all.extend(replies);
        let fixture = fixture(all);
        fixture.sync().unwrap();
        fixture.rename(&fixture.event_id(), "Local").unwrap();
        fixture.sync().unwrap();
        fixture
    }

    pub(super) fn resolve(&self, resolution: crate::sync::conflicts::ConflictResolution) {
        let conflict = self.engine.list_conflicts(None).unwrap().remove(0);
        self.engine
            .resolve_with_credential(
                &conflict.summary.id,
                &conflict.summary.revision,
                resolution,
                "password",
            )
            .unwrap();
    }

    pub(super) fn delete(&self) -> crate::database::Result<()> {
        let id = self.event_id();
        self.database
            .with(|connection| crate::events::repository::delete(connection, &id))
    }
}
