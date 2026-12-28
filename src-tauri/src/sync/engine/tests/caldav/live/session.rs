use super::*;

pub(super) struct Session {
    pub(super) live: Live,
    pub(super) database: Arc<crate::database::Database>,
    pub(super) engine: SyncEngine,
    pub(super) account_id: String,
    pub calendar_id: String,
    _temp: TempDatabase,
}

impl Session {
    pub(super) fn start() -> Self {
        let live = Live::from_environment();
        let calendars = discover(&live.transport(), "user", "pass").unwrap();
        let writable = calendars
            .iter()
            .find(|calendar| calendar.name == "Live")
            .unwrap();
        assert_eq!(writable.access_level.as_db(), "writer");
        let shared = calendars.iter().any(|calendar| calendar.name == "Shared");
        assert!(!shared, "another principal's calendar is not in this home");
        assert!(discover(&live.transport(), "user", "wrong").is_err());

        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
        database
            .with(|connection| {
                connection.execute(
                    "UPDATE calendars SET provider_calendar_id = ?2 WHERE id = ?1",
                    rusqlite::params![calendar_id, writable.provider_calendar_id],
                )?;
                connection.execute(
                    "UPDATE accounts SET provider_subject = 'user' WHERE id = ?1",
                    [&account_id],
                )?;
                Ok(())
            })
            .unwrap();
        let provider = CalDavProvider {
            loopback: Some(live.transport()),
            rediscover: true,
            scheduling: false,
        };
        let engine = SyncEngine::with_resolver(database.clone(), Arc::new(Resolver(provider)))
            .with_metadata_refresh();

        Self {
            live,
            database,
            engine,
            account_id,
            calendar_id,
            _temp: temp,
        }
    }

    pub(super) fn sync(&self, label: &str) {
        let report = self
            .engine
            .sync_account_with_credential(&self.account_id, "pass")
            .unwrap();
        assert_eq!(report.outcome, SyncOutcome::Successful, "{label}");
    }

    pub(super) fn rows(&self, query: &str) -> Vec<String> {
        self.database
            .with(|connection| {
                let mut statement = connection.prepare(query)?;
                let rows = statement
                    .query_map([], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                Ok(rows)
            })
            .unwrap_or_else(|error| panic!("{query}: {error:?}"))
    }

    pub(super) fn titles(&self) -> Vec<String> {
        self.rows("SELECT title FROM events WHERE deleted_at IS NULL ORDER BY starts_at, title")
    }

    pub(super) fn ids(&self) -> Vec<String> {
        self.rows("SELECT id FROM events WHERE deleted_at IS NULL ORDER BY starts_at, title")
    }

    pub(super) fn settled(&self, label: &str) {
        assert!(
            self.rows("SELECT status FROM sync_outbox").is_empty(),
            "{label}"
        );
        assert!(
            self.rows("SELECT id FROM sync_conflicts").is_empty(),
            "{label}"
        );
    }
}
