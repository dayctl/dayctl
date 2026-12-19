use rusqlite::{Connection, params};
use uuid::Uuid;

use super::{TempDatabase, seed_v4};
use crate::database::{Database, Error, migrations};

const DRAFT_PROVIDER_ACCOUNTS: &str =
    include_str!("fixtures/provider_accounts_without_authority.sql");

pub(crate) struct Legacy {
    pub database: TempDatabase,
    pub account_id: String,
}

pub(crate) fn legacy(version: usize) -> Legacy {
    let database = TempDatabase::new();
    std::fs::create_dir_all(database.0.clone()).unwrap();
    let mut connection = database.raw();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..5]).unwrap();
    connection
        .execute_batch(
            "ALTER TABLE calendar_sync_state ADD COLUMN last_attempt_at TEXT;
             PRAGMA user_version = 6;",
        )
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..8]).unwrap();
    let (_, account_id, calendar_id, _) = seed_v4(&mut connection);
    seed_more(&connection, &account_id, &calendar_id);
    install_draft_provider_accounts(&mut connection);
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..version]).unwrap();
    if version >= 11 {
        seed_series(&connection);
    }
    Legacy {
        database,
        account_id,
    }
}

fn seed_more(connection: &Connection, account_id: &str, first_calendar: &str) {
    for name in ["Team", "Holidays"] {
        let calendar = Uuid::new_v4().to_string();
        connection
            .execute(
                "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
                 access_level, is_default, visible, sync_enabled, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 'google', ?4, '#112233', 'reader', 0, 1, 1, 'c', 'u')",
                params![calendar, account_id, format!("{name}-calendar"), name],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO calendar_sync_state (calendar_id, account_id, sync_token, last_success_at, generation)
                 VALUES (?1, ?2, ?3, '2026-12-07T00:00:00Z', 3)",
                params![calendar, account_id, format!("cursor-{name}")],
            )
            .unwrap();
    }
    for (operation, title) in [("create", "Pending create"), ("delete", "Pending delete")] {
        let id = Uuid::new_v4().to_string();
        connection
            .execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, '2026-12-08T09:00:00.000Z', '2026-12-08T10:00:00.000Z', 'c', 'u')",
                params![id, first_calendar, title],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation, status, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, '{}', 'pending', 'created', 'updated')",
                params![Uuid::new_v4().to_string(), account_id, first_calendar, id, operation],
            )
            .unwrap();
    }
    connection
        .execute(
            "UPDATE calendar_sync_state SET generation = 4 WHERE calendar_id = ?1",
            [first_calendar],
        )
        .unwrap();
}

fn install_draft_provider_accounts(connection: &mut Connection) {
    connection
        .execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")
        .unwrap();
    let transaction = connection.transaction().unwrap();
    transaction.execute_batch(DRAFT_PROVIDER_ACCOUNTS).unwrap();
    transaction.pragma_update(None, "user_version", 9).unwrap();
    transaction.commit().unwrap();
    connection
        .execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;")
        .unwrap();
}

fn seed_series(connection: &Connection) {
    let series = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO event_series (id, calendar_id, title, time_kind, starts, duration, rule,
             rdates, exdates, created_at, updated_at)
             VALUES (?1, 'local-personal', 'Preserved series', 'date', '2026-12-07', 1,
             'FREQ=DAILY;COUNT=5', '[]', '[]', 'created', 'updated')",
            [&series],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO event_exceptions (series_id, position) VALUES (?1, '20261208')",
            [&series],
        )
        .unwrap();
}

const IDENTITY_QUERIES: [&str; 9] = [
    "SELECT id, provider, provider_subject, email, display_name, status, created_at, updated_at FROM accounts ORDER BY id",
    "SELECT id, account_id, provider_calendar_id, source, name, color, access_level, is_default, visible, sync_enabled, created_at, updated_at FROM calendars ORDER BY id",
    "SELECT * FROM events ORDER BY id",
    "SELECT * FROM external_event_links ORDER BY id",
    "SELECT calendar_id, account_id, sync_token, last_success_at, generation FROM calendar_sync_state ORDER BY calendar_id",
    "SELECT * FROM sync_outbox ORDER BY id",
    "SELECT * FROM sync_conflicts ORDER BY id",
    "SELECT id, calendar_id, title, time_kind, starts, rule, rdates, exdates FROM event_series ORDER BY id",
    "SELECT series_id, position FROM event_exceptions ORDER BY series_id, position",
];

fn identities(connection: &Connection, version: usize) -> Vec<Vec<String>> {
    IDENTITY_QUERIES
        .iter()
        .filter(|sql| {
            version >= 11 || !sql.contains("event_series") && !sql.contains("event_exceptions")
        })
        .map(|sql| {
            let mut statement = connection.prepare(sql).unwrap();

            let columns: Vec<usize> = (0..statement.column_count())
                .filter(|index| {
                    !["progress", "base_payload"].contains(&statement.column_name(*index).unwrap())
                })
                .collect();
            statement
                .query_map([], |row| {
                    columns
                        .iter()
                        .copied()
                        .map(|index| row.get_ref(index).map(|value| format!("{value:?}")))
                        .collect::<rusqlite::Result<Vec<_>>>()
                        .map(|values| values.join("|"))
                })
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap()
        })
        .collect()
}

fn has_column(connection: &Connection, table: &str, column: &str) -> bool {
    connection
        .query_row(
            &format!("SELECT count(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
            [column],
            |row| row.get::<_, i64>(0),
        )
        .unwrap()
        > 0
}

fn trigger_names(connection: &Connection) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

fn assert_healthy(connection: &Connection) {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .unwrap();
    assert_eq!(integrity, "ok");
    let violations: i64 = connection
        .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(violations, 0);
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version as usize, migrations::MIGRATIONS.len());
}

#[test]
fn the_fixtures_reproduce_the_observed_drift() {
    for version in [10, 12] {
        let fixture = legacy(version);
        let connection = fixture.database.raw();

        assert!(!has_column(&connection, "accounts", "provider_authority"));
        assert!(!has_column(
            &connection,
            "calendar_sync_state",
            "failure_count"
        ));
        assert!(has_column(
            &connection,
            "calendar_sync_state",
            "last_attempt_at"
        ));
        assert_eq!(
            has_column(&connection, "event_series", "revision"),
            version == 12
        );
        assert!(has_column(&connection, "sync_conflicts", "revision"));
        assert_eq!(
            trigger_names(&connection)
                .into_iter()
                .filter(|name| name.contains("provider"))
                .count(),
            3
        );
        let stored: u32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap();
        assert_eq!(stored as usize, version);
    }
}

#[test]
fn account_resolution_fails_on_the_unrepaired_schema() {
    let fixture = legacy(12);
    let connection = fixture.database.raw();

    let result = crate::sync::account_identity_for_tests(&connection, &fixture.account_id);

    assert!(matches!(result, Err(Error::Storage)));
}

#[test]
fn incomplete_schemas_are_repaired_without_losing_or_changing_any_identity() {
    for version in [10, 12] {
        let fixture = legacy(version);
        let before = identities(&fixture.database.raw(), version);

        let database = Database::new(fixture.database.path());
        database.with(|_| Ok(())).unwrap();
        drop(database);

        let connection = fixture.database.raw();
        assert_eq!(
            identities(&connection, version),
            before,
            "version {version}"
        );
        assert_healthy(&connection);
        assert!(has_column(&connection, "accounts", "provider_authority"));
        let (authority, default): (String, i64) = connection
            .query_row(
                "SELECT (SELECT provider_authority FROM accounts), (SELECT min(failure_count) FROM calendar_sync_state)",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!((authority.as_str(), default), ("", 0));
        assert_eq!(
            trigger_names(&connection)
                .iter()
                .filter(|name| name.contains("provider"))
                .count(),
            3
        );
        assert!(
            connection
                .execute(
                    "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at)
                     VALUES (?1, 'google', '', 'migration-subject', 'x@example.com', 'connected', 'c', 'u')",
                    [Uuid::new_v4().to_string()],
                )
                .is_err()
        );
    }
}

#[test]
fn repeated_startup_changes_nothing_after_a_repair() {
    let fixture = legacy(12);
    Database::new(fixture.database.path())
        .with(|_| Ok(()))
        .unwrap();
    let after_first = identities(&fixture.database.raw(), 12);
    let schema_first = schema_text(&fixture.database.raw());

    Database::new(fixture.database.path())
        .with(|_| Ok(()))
        .unwrap();

    assert_eq!(identities(&fixture.database.raw(), 12), after_first);
    assert_eq!(schema_text(&fixture.database.raw()), schema_first);
}

fn schema_text(connection: &Connection) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT type || ':' || name || ':' || sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

#[test]
fn every_published_baseline_and_healthy_version_upgrades_to_the_canonical_schema() {
    for version in 0..=migrations::MIGRATIONS.len() {
        let fixture = super::schema(version);
        Database::new(fixture.path()).with(|_| Ok(())).unwrap();

        assert_healthy(&fixture.raw());
    }
}

#[test]
fn an_unrecognized_account_table_is_rejected_and_rolled_back() {
    let fixture = legacy(12);
    fixture
        .database
        .raw()
        .execute_batch("ALTER TABLE accounts ADD COLUMN surprise TEXT;")
        .unwrap();
    let before = identities(&fixture.database.raw(), 12);
    let schema_before = schema_text(&fixture.database.raw());

    let result = Database::new(fixture.database.path()).with(|_| Ok(()));

    assert!(matches!(result, Err(Error::IncompatibleSchema)));
    let connection = fixture.database.raw();
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 12);
    assert_eq!(identities(&connection, 12), before);
    assert_eq!(schema_text(&connection), schema_before);
}

#[test]
fn a_current_database_with_a_missing_object_is_refused_without_changes() {
    let fixture = super::schema(migrations::MIGRATIONS.len());
    fixture
        .raw()
        .execute_batch(
            "DROP INDEX one_default_calendar; ALTER TABLE sync_conflicts ADD COLUMN extra TEXT;",
        )
        .unwrap();
    let before = schema_text(&fixture.raw());

    let result = Database::new(fixture.path()).with(|_| Ok(()));

    assert!(matches!(result, Err(Error::IncompatibleSchema)));
    assert_eq!(schema_text(&fixture.raw()), before);
}

fn stored_version(connection: &Connection) -> u32 {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap()
}

fn assert_recovery_refused(sql: &str) {
    let fixture = legacy(12);
    fixture.database.raw().execute_batch(sql).unwrap();
    let rows = identities(&fixture.database.raw(), 12);
    let schema = schema_text(&fixture.database.raw());

    let result = Database::new(fixture.database.path()).with(|_| Ok(()));

    assert!(matches!(result, Err(Error::IncompatibleSchema)), "{sql}");
    let connection = fixture.database.raw();
    assert_eq!(stored_version(&connection), 12);
    assert_eq!(identities(&connection, 12), rows);
    assert_eq!(schema_text(&connection), schema);
}

#[test]
fn recovery_refuses_accounts_it_cannot_reconstruct() {
    assert_recovery_refused(
        "DROP TRIGGER account_provider_immutable_with_calendars;
         UPDATE accounts SET provider = 'caldav';",
    );
    assert_recovery_refused(
        "PRAGMA ignore_check_constraints = ON; UPDATE accounts SET status = 'unknown';",
    );
    assert_recovery_refused(
        "PRAGMA writable_schema = ON;
         UPDATE sqlite_schema SET sql = replace(sql, 'display_name TEXT', 'display_name BLOB')
         WHERE name = 'accounts';",
    );
    assert_recovery_refused(
        "PRAGMA writable_schema = ON;
         UPDATE sqlite_schema SET sql = replace(sql, '''connected''', '''Connected''')
         WHERE name = 'accounts';",
    );
    assert_recovery_refused(
        "CREATE TRIGGER custom_account_trigger AFTER UPDATE ON accounts BEGIN SELECT 1; END;",
    );
    assert_recovery_refused("CREATE TABLE leftover (value TEXT);");
}

#[test]
fn the_released_version_eight_account_table_is_a_supported_source() {
    let fixture = legacy(12);
    let released = super::schema(8);
    let create: String = released
        .raw()
        .query_row(
            "SELECT sql FROM sqlite_master WHERE name = 'accounts'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    fixture
        .database
        .raw()
        .execute_batch(&format!(
            "PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;
             CREATE TEMP TABLE kept AS SELECT * FROM accounts;
             DROP TRIGGER account_provider_immutable_with_calendars;
             DROP TABLE accounts;
             {create};
             INSERT INTO accounts SELECT * FROM kept;"
        ))
        .unwrap();
    let before = identities(&fixture.database.raw(), 12);

    Database::new(fixture.database.path())
        .with(|_| Ok(()))
        .unwrap();

    assert_eq!(identities(&fixture.database.raw(), 12), before);
    assert_healthy(&fixture.database.raw());
}

#[test]
fn recovery_stays_on_version_thirteen_when_a_later_migration_changes_the_schema() {
    let mut list = migrations::MIGRATIONS.to_vec();
    list.push("ALTER TABLE accounts ADD COLUMN nickname TEXT;");
    let fixture = legacy(12);
    let mut connection = fixture.database.raw();

    migrations::migrate(&mut connection, &list).unwrap();

    assert_eq!(stored_version(&connection) as usize, list.len());
    assert!(has_column(&connection, "accounts", "provider_authority"));
    let latest = crate::database::schema::reference(&list).unwrap();
    crate::database::schema::validate_against(&connection, &latest).unwrap();
}

#[test]
fn foreign_key_violations_stop_both_rebuilding_migrations_before_they_commit() {
    let orphan = "PRAGMA foreign_keys = OFF;
                  UPDATE events SET calendar_id = 'no-such-calendar';";
    for (version, mut connection, _keep) in [
        {
            let database = super::schema(8);
            super::seed_v4(&mut database.raw());
            (8, database.raw(), database)
        },
        {
            let fixture = legacy(12);
            (12, fixture.database.raw(), fixture.database)
        },
    ] {
        connection.execute_batch(orphan).unwrap();
        connection
            .execute_batch("PRAGMA foreign_keys = ON;")
            .unwrap();
        let schema = schema_text(&connection);
        let events: String = events_text(&connection);

        let result = migrations::migrate(&mut connection, &migrations::MIGRATIONS[..version + 1]);

        assert!(result.is_err(), "version {version}");
        assert_eq!(stored_version(&connection), version as u32);
        assert_eq!(schema_text(&connection), schema);
        assert_eq!(events_text(&connection), events);
        for (pragma, expected) in [("foreign_keys", 1), ("legacy_alter_table", 0)] {
            let value: i64 = connection
                .pragma_query_value(None, pragma, |row| row.get(0))
                .unwrap();
            assert_eq!(value, expected, "{pragma}");
        }
    }
}

fn events_text(connection: &Connection) -> String {
    connection
        .query_row(
            "SELECT group_concat(id || calendar_id || title || updated_at) FROM events",
            [],
            |row| row.get(0),
        )
        .unwrap()
}
