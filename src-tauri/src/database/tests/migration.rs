use rusqlite::Connection;
use uuid::Uuid;

use super::{TempDatabase, drop_default_column, migrations, schema, seed_v4};
use crate::calendars::repository as calendars;
use crate::events::repository as events;

#[test]
fn fresh_database_uses_personal_and_reopens() {
    let fixture = TempDatabase::new();
    let listed = fixture.open().with(calendars::list).unwrap();
    assert_eq!(
        (listed[0].id.as_str(), listed[0].name.as_str()),
        ("local-personal", "Personal")
    );
    assert!(listed[0].is_default);
    assert!(fixture.open().with(events::list).unwrap().is_empty());
}

#[test]
fn schema_one_migrates_and_preserves_event_identity_and_content() {
    let fixture = schema(1);
    let event_id = Uuid::new_v4().to_string();
    fixture.raw().execute(
        "INSERT INTO events (id, title, all_day, starts_at, ends_at, created_at, updated_at)
         VALUES (?1, 'Version one event', 0, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', 'created', 'updated')",
        [&event_id],
    ).unwrap();
    let database = fixture.open();
    let calendar_list = database.with(calendars::list).unwrap();
    let event_list = database.with(events::list).unwrap();
    assert_eq!(calendar_list[0].id, "local-personal");
    assert!(calendar_list[0].is_default);
    assert_eq!(event_list[0].id, event_id);
    assert_eq!(event_list[0].content.title, "Version one event");
    assert_eq!(event_list[0].calendar_id, "local-personal");
    assert_eq!(fixture.open().with(events::list).unwrap().len(), 1);
}

#[test]
fn version_four_without_column_migrates_and_preserves_all_records() {
    let fixture = schema(4);
    let mut connection = fixture.raw();
    let (event_id, account_id, calendar_id, link_id) = seed_v4(&mut connection);
    drop_default_column(&connection);
    drop(connection);

    let database = fixture.open();
    let calendar_list = database.with(calendars::list).unwrap();
    let event_list = database.with(events::list).unwrap();
    assert_eq!(calendar_list.len(), 2);
    assert!(
        calendar_list
            .iter()
            .any(|calendar| calendar.id == calendar_id)
    );
    assert_eq!(event_list.len(), 1);
    assert_eq!(
        (
            event_list[0].id.as_str(),
            event_list[0].content.title.as_str()
        ),
        (event_id.as_str(), "Preserved event")
    );
    assert_eq!(super::defaults(&database), vec!["local-personal"]);
    database
        .with(|connection| {
            let (conflict_id, revision): (String, String) = connection.query_row(
                "SELECT id, revision FROM sync_conflicts WHERE account_id = ?1",
                [&account_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            assert_eq!(revision, conflict_id);
            let preserved: (String, String, String, u32, u32) = connection.query_row(
                "SELECT a.email, s.sync_token, l.etag,
             (SELECT count(*) FROM sync_outbox WHERE account_id = a.id),
             (SELECT count(*) FROM sync_conflicts WHERE account_id = a.id)
             FROM accounts a JOIN calendar_sync_state s ON s.account_id = a.id
             JOIN external_event_links l ON l.account_id = a.id WHERE a.id = ?1",
                [&account_id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )?;
            assert_eq!(preserved.0, "migration@example.com");
            assert_eq!(preserved.1, "opaque-cursor");
            assert_eq!(preserved.2, "etag-1");
            assert_eq!((preserved.3, preserved.4), (1, 1));
            let link_count: u32 = connection.query_row(
                "SELECT count(*) FROM external_event_links WHERE id = ?1",
                [&link_id],
                |row| row.get(0),
            )?;
            assert_eq!(link_count, 1);
            Ok(())
        })
        .unwrap();
    assert_eq!(fixture.open().with(events::list).unwrap()[0].id, event_id);
}

#[test]
fn migration_failure_rolls_back_column_version_and_event_rows() {
    let fixture = schema(4);
    let mut connection = fixture.raw();
    let (event_id, account_id, _, _) = seed_v4(&mut connection);
    drop_default_column(&connection);
    connection
        .execute_batch(
            "CREATE TRIGGER reject_calendar_update BEFORE UPDATE ON calendars
         BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;",
        )
        .unwrap();
    drop(connection);

    assert!(fixture.open().with(calendars::list).is_err());
    let connection = fixture.raw();
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    let has_column: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('calendars') WHERE name = 'is_default')",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let preserved_id: String = connection
        .query_row("SELECT id FROM events", [], |row| row.get(0))
        .unwrap();
    let retained: (u32, u32, u32, u32) = connection
        .query_row(
            "SELECT
               (SELECT count(*) FROM accounts WHERE id = ?1),
               (SELECT count(*) FROM calendar_sync_state WHERE account_id = ?1),
               (SELECT count(*) FROM sync_outbox WHERE account_id = ?1),
               (SELECT count(*) FROM sync_conflicts WHERE account_id = ?1)",
            [&account_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .unwrap();
    assert_eq!(version, 4);
    assert!(!has_column);
    assert_eq!(preserved_id, event_id);
    assert_eq!(retained, (1, 1, 1, 1));
}

#[test]
fn conflict_revision_migration_failure_rolls_back_schema_and_existing_conflicts() {
    let fixture = schema(7);
    let mut connection = fixture.raw();
    let (_, account_id, _, _) = seed_v4(&mut connection);
    connection
        .execute_batch(
            "CREATE TRIGGER reject_conflict_revision BEFORE UPDATE ON sync_conflicts
         BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;",
        )
        .unwrap();

    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    let has_revision: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('sync_conflicts') WHERE name='revision')",
        [], |row| row.get(0),
    ).unwrap();
    let count: u32 = connection
        .query_row(
            "SELECT count(*) FROM sync_conflicts WHERE account_id=?1",
            [&account_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(version, 7);
    assert!(!has_revision);
    assert_eq!(count, 1);
}

#[test]
fn provider_migration_preserves_google_state_and_accepts_isolated_caldav_identity() {
    let fixture = schema(8);
    let mut before = fixture.raw();
    let (event_id, account_id, calendar_id, link_id) = seed_v4(&mut before);
    before
        .execute(
            "UPDATE events SET deleted_at = '2026-12-10T00:00:00Z' WHERE id = ?1",
            [&event_id],
        )
        .unwrap();
    before.execute(
        "UPDATE sync_outbox SET status = 'retry', attempt_count = 3, retry_after = '2026-12-12T00:00:00Z', base_etag = 'base-7' WHERE event_id = ?1",
        [&event_id],
    ).unwrap();
    before.execute(
        "UPDATE sync_conflicts SET resolution_status = 'queued', revision = 'revision-8' WHERE account_id = ?1",
        [&account_id],
    ).unwrap();
    drop(before);

    let database = fixture.open();
    database.with(|connection| {
        let preserved: (String, String, String, String, u32, String, String) = connection.query_row(
            "SELECT e.id, e.deleted_at, l.etag, s.sync_token, o.attempt_count, o.base_etag, f.revision
             FROM events e JOIN external_event_links l ON l.event_id=e.id
             JOIN calendar_sync_state s ON s.calendar_id=l.calendar_id
             JOIN sync_outbox o ON o.event_id=e.id JOIN sync_conflicts f ON f.event_id=e.id
             WHERE e.id=?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?)),
        )?;
        assert_eq!(preserved, (event_id.clone(), "2026-12-10T00:00:00Z".to_owned(), "etag-1".to_owned(), "opaque-cursor".to_owned(), 3, "base-7".to_owned(), "revision-8".to_owned()));
        let mutation_state: (String, String, u32) = connection.query_row(
            "SELECT mutation, status, attempt_count FROM sync_outbox WHERE event_id=?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        assert_eq!(mutation_state, ("{}".to_owned(), "retry".to_owned(), 3));
        let foreign_key_violations: u32 = connection.query_row(
            "SELECT count(*) FROM pragma_foreign_key_check",
            [],
            |row| row.get(0),
        )?;
        assert_eq!(foreign_key_violations, 0);

        let caldav_account = "12345678-1234-1234-1234-123456789012";
        connection.execute(
            "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at)
             VALUES (?1, 'caldav', 'https://dav.example.test', 'shared-subject', 'dav@example.test', 'connected', 'created', 'updated')",
            [caldav_account],
        )?;
        connection.execute(
            "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
             VALUES ('22345678-1234-1234-1234-123456789012', 'google', 'shared-subject', 'google@example.test', 'connected', 'created', 'updated')",
            [],
        )?;
        connection.execute(
            "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at)
             VALUES ('32345678-1234-1234-1234-123456789012', 'caldav', 'https://other.example.test', 'shared-subject', 'other-dav@example.test', 'connected', 'created', 'updated')",
            [],
        )?;
        let provider_scoped_subjects: u32 = connection.query_row(
            "SELECT count(*) FROM accounts WHERE provider_subject='shared-subject'",
            [],
            |row| row.get(0),
        )?;
        assert_eq!(provider_scoped_subjects, 3);
        connection.execute(
            "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, created_at, updated_at)
             VALUES ('caldav-calendar', ?1, 'https://dav.example.test/cal/', 'caldav', 'CalDAV', '#123456', 'owner', 'created', 'updated')",
            [caldav_account],
        )?;
        let mismatch = connection.execute(
            "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, created_at, updated_at)
             VALUES ('mismatched-calendar', ?1, 'other', 'google', 'Bad', '#123456', 'owner', 'created', 'updated')",
            [caldav_account],
        );
        assert!(mismatch.is_err());
        Ok(())
    }).unwrap();
    let caldav_calendar = database
        .with(calendars::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.id == "caldav-calendar")
        .unwrap();
    assert_eq!(
        caldav_calendar.source,
        crate::calendars::model::CalendarSource::Caldav
    );
    assert!(!calendar_id.is_empty());
    assert!(!link_id.is_empty());
}

#[test]
fn provider_migration_failure_rolls_back_tables_and_restores_foreign_keys() {
    let fixture = schema(8);
    let mut connection = fixture.raw();
    let (_, account_id, _, _) = seed_v4(&mut connection);
    connection
        .execute_batch(
            "CREATE TRIGGER calendars_provider_matches_account_insert BEFORE INSERT ON calendars
             BEGIN SELECT RAISE(ABORT, 'fixture trigger'); END;",
        )
        .unwrap();

    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    let foreign_keys: bool = connection
        .pragma_query_value(None, "foreign_keys", |row| row.get(0))
        .unwrap();
    let account_count: u32 = connection
        .query_row(
            "SELECT count(*) FROM accounts WHERE id=?1",
            [&account_id],
            |row| row.get(0),
        )
        .unwrap();
    let temporary_tables: u32 = connection
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name IN ('accounts_provider_v8', 'calendars_provider_v8')",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(version, 8);
    assert!(foreign_keys);
    assert_eq!(account_count, 1);
    assert_eq!(temporary_tables, 0);
}

fn dump(connection: &Connection, table: &str) -> Vec<String> {
    let mut statement = connection
        .prepare(&format!("SELECT * FROM {table} ORDER BY 1"))
        .unwrap();

    let columns: Vec<usize> = (0..statement.column_count())
        .filter(|index| {
            ![
                "progress",
                "remote_name",
                "pending_name",
                "rename_scope",
                "rename_failed",
                "base_payload",
            ]
            .contains(&statement.column_name(*index).unwrap())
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
}

const PRESERVED: [&str; 7] = [
    "accounts",
    "calendars",
    "events",
    "external_event_links",
    "calendar_sync_state",
    "sync_outbox",
    "sync_conflicts",
];

fn preserved(connection: &Connection) -> Vec<Vec<String>> {
    PRESERVED
        .iter()
        .map(|table| dump(connection, table))
        .collect()
}

fn version(connection: &Connection) -> u32 {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap()
}

#[test]
fn recurrence_migrations_preserve_existing_rows_and_roll_back_on_failure() {
    let fixture = schema(9);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    let before = preserved(&connection);

    connection
        .execute_batch("CREATE TABLE event_exceptions (blocker TEXT);")
        .unwrap();
    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    assert_eq!(version(&connection), 9);
    assert!(connection.prepare("SELECT 1 FROM event_series").is_err());

    connection
        .execute_batch("DROP TABLE event_exceptions;")
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    assert_eq!(preserved(&connection), before);
}

#[test]
fn schedule_migration_upgrades_version_ten_and_rolls_back_on_failure() {
    let fixture = schema(10);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    let before = preserved(&connection);

    connection
        .execute_batch("CREATE INDEX event_series_calendar ON events(calendar_id);")
        .unwrap();
    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    assert_eq!(version(&connection), 10);
    assert!(
        connection
            .prepare("SELECT event_id FROM event_series")
            .is_ok()
    );

    connection
        .execute_batch("DROP INDEX event_series_calendar;")
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    assert_eq!(version(&connection) as usize, migrations::MIGRATIONS.len());
    assert!(
        connection
            .prepare("SELECT time_kind FROM event_series")
            .is_ok()
    );
    assert_eq!(preserved(&connection), before);
}

#[test]
fn untitled_migration_only_converts_placeholders_google_never_named() {
    let fixture = schema(13);
    let mut connection = fixture.raw();
    let (event, account, calendar, _) = seed_v4(&mut connection);
    connection
        .execute_batch("UPDATE events SET title = '(No title)'; DELETE FROM sync_outbox;")
        .unwrap();
    connection
        .execute(
            "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation,
             status, created_at, updated_at) VALUES (lower(hex(randomblob(18))), ?1, ?2, ?3, 'update',
             '{\"version\":1,\"mutation\":{\"kind\":\"upsert\",\"event\":{\"title\":\"(No title)\"}}}',
             'pending', 'c', 'u')",
            [&account, &calendar, &event],
        )
        .unwrap();
    let title = |connection: &rusqlite::Connection| -> (String, String) {
        connection
            .query_row(
                "SELECT e.title, json_extract(o.mutation, '$.mutation.event.title')
                 FROM events e JOIN sync_outbox o ON o.event_id = e.id",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap()
    };
    let named = schema(13);
    let mut literal = named.raw();
    seed_v4(&mut literal);
    literal
        .execute_batch(
            "UPDATE events SET title = '(No title)';
             UPDATE external_event_links SET provider_payload = '{\"summary\":\"(No title)\"}';",
        )
        .unwrap();

    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..14]).unwrap();
    migrations::migrate(&mut literal, &migrations::MIGRATIONS[..14]).unwrap();

    assert_eq!(title(&connection), ("\u{1f}".to_owned(), String::new()));
    let kept: String = literal
        .query_row("SELECT title FROM events", [], |row| row.get(0))
        .unwrap();
    assert_eq!(kept, "(No title)");
}

#[test]
fn a_populated_version_14_database_loses_the_sentinel_and_nothing_else() {
    let fixture = schema(14);
    let mut connection = fixture.raw();
    let (event, account, calendar, _) = seed_v4(&mut connection);
    connection
        .execute_batch("UPDATE events SET title = char(31); DELETE FROM sync_outbox;")
        .unwrap();

    connection
        .execute_batch(&format!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, created_at, updated_at)
             VALUES ('22222222-2222-4222-8222-222222222222', '{calendar}', '(No title)', 1,
               '2026-12-01', '2026-12-02', 'c', 'u');
             INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag,
               mutation, status, created_at, updated_at) VALUES
               ('33333333-3333-4333-8333-333333333333', '{account}', '{calendar}', '{event}',
                'update', 'etag', '{{}}', 'conflict', 'c', 'u');
             DELETE FROM sync_conflicts WHERE event_id != '{event}';
             UPDATE sync_conflicts SET resolution_status = 'queued', resolution_event_id = '{event}';
             INSERT OR REPLACE INTO calendar_sync_state (calendar_id, account_id, sync_token)
               VALUES ('{calendar}', '{account}', 'cursor');"
        ))
        .unwrap();
    let snapshot = |connection: &rusqlite::Connection| -> Vec<String> {
        [
            "SELECT group_concat(id || calendar_id || all_day || coalesce(start_date, starts_at) || created_at) FROM events",
            "SELECT group_concat(id || event_id || provider_event_id || provider_payload) FROM external_event_links",
            "SELECT group_concat(id || event_id || status || mutation || base_etag) FROM sync_outbox",
            "SELECT group_concat(id || event_id || resolution_status || resolution_event_id || revision) FROM sync_conflicts",
            "SELECT group_concat(calendar_id || sync_token) FROM calendar_sync_state",
            "SELECT group_concat(name || sql) FROM sqlite_schema WHERE tbl_name = 'events' AND type != 'table' AND name != 'events_remove_reminders'",
        ]
        .into_iter()
        .map(|sql| {
            connection
                .query_row(sql, [], |row| row.get::<_, Option<String>>(0))
                .unwrap()
                .unwrap_or_default()
        })
        .collect()
    };
    let before = snapshot(&connection);
    drop(connection);

    crate::database::Database::new(fixture.path())
        .with(|_| Ok(()))
        .unwrap();

    let connection = fixture.raw();
    assert_eq!(snapshot(&connection), before);
    let titles: String = connection
        .query_row(
            "SELECT group_concat('[' || title || ']', '') FROM (SELECT title FROM events ORDER BY title)",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(titles, "[][(No title)]");
    let checks: (i64, String) = connection
        .query_row(
            "SELECT (SELECT count(*) FROM pragma_foreign_key_check),
             (SELECT group_concat(integrity_check) FROM pragma_integrity_check)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(checks, (0, "ok".to_owned()));
}

#[test]
fn a_failed_table_rebuild_leaves_version_14_untouched() {
    let fixture = schema(14);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    connection
        .execute_batch("CREATE TABLE events_v3 (blocker TEXT);")
        .unwrap();

    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());

    let state: (u32, i64, bool) = connection
        .query_row(
            "SELECT (SELECT user_version FROM pragma_user_version), (SELECT count(*) FROM events),
             (SELECT foreign_keys FROM pragma_foreign_keys)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!((state.0, state.1), (14, 1));
}

#[test]
fn a_populated_version_15_database_gains_workflow_storage_and_keeps_every_row() {
    let fixture = schema(15);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    let tables = [
        "events",
        "external_event_links",
        "sync_conflicts",
        "calendar_sync_state",
        "event_series",
    ];
    let before: Vec<_> = tables
        .iter()
        .map(|table| dump(&connection, table))
        .collect();
    let queued = dump(&connection, "sync_outbox");
    drop(connection);

    crate::database::Database::new(fixture.path())
        .with(|_| Ok(()))
        .unwrap();

    let connection = fixture.raw();
    assert_eq!(version(&connection) as usize, migrations::MIGRATIONS.len());
    let after: Vec<_> = tables
        .iter()
        .map(|table| dump(&connection, table))
        .collect();
    assert_eq!(after, before);
    assert_eq!(dump(&connection, "sync_outbox"), queued);
    let checks: (i64, String, i64) = connection
        .query_row(
            "SELECT (SELECT count(*) FROM pragma_foreign_key_check),
             (SELECT group_concat(quick_check) FROM pragma_quick_check),
             (SELECT count(*) FROM series_masters)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(checks, (0, "ok".to_owned(), 0));
}

#[test]
fn outbox_baseline_backfill_requires_matching_google_identity_and_revision() {
    let fixture = schema(17);
    let mut connection = fixture.raw();
    let (event, account, calendar, link) = seed_v4(&mut connection);
    connection
        .execute(
            "UPDATE external_event_links SET provider_payload = ?2 WHERE id = ?1",
            rusqlite::params![link, r#"{"id":"provider-event","iCalUID":"uid"}"#],
        )
        .unwrap();
    let matching = Uuid::new_v4().to_string();
    let mismatched = Uuid::new_v4().to_string();
    connection
        .execute(
            "UPDATE sync_outbox SET id = ?2, base_etag = 'etag-1' WHERE event_id = ?1",
            rusqlite::params![event, matching],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation,
             base_etag, mutation, status, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'update', 'stale-etag', '{}', 'pending', 'c', 'u')",
            rusqlite::params![mismatched, account, calendar, event],
        )
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();

    let baselines: (Option<String>, Option<String>) = connection
        .query_row(
            "SELECT (SELECT base_payload FROM sync_outbox WHERE id = ?1),
             (SELECT base_payload FROM sync_outbox WHERE id = ?2)",
            rusqlite::params![matching, mismatched],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(
        baselines.0.as_deref(),
        Some(r#"{"id":"provider-event","iCalUID":"uid"}"#)
    );
    assert_eq!(baselines.1, None);
}

#[test]
fn every_historical_schema_upgrades_to_current_and_reopens() {
    for historical in 1..=migrations::MIGRATIONS.len() {
        let fixture = schema(historical);
        fixture.open().with(calendars::list).unwrap();
        assert_eq!(
            version(&fixture.raw()) as usize,
            migrations::MIGRATIONS.len()
        );
        assert!(fixture.open().with(events::list).is_ok());
    }
}

#[test]
fn a_newer_schema_is_refused_unchanged_instead_of_listing_empty_data() {
    let fixture = schema(migrations::MIGRATIONS.len());
    let event_id = Uuid::new_v4().to_string();
    fixture
        .open()
        .with(|connection| {
            connection.execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, 'local-personal', 'Kept', 0, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', 'created', 'updated')",
                [&event_id],
            )?;
            Ok(())
        })
        .unwrap();
    let newer = migrations::MIGRATIONS.len() as u32 + 1;
    fixture
        .raw()
        .pragma_update(None, "user_version", newer)
        .unwrap();

    let opened = fixture.open();
    assert!(matches!(
        opened.with(events::list),
        Err(crate::database::error::Error::UnsupportedSchema)
    ));
    assert_eq!(version(&fixture.raw()), newer);
    let rows: i64 = fixture
        .raw()
        .query_row(
            "SELECT COUNT(*) FROM events WHERE id = ?1",
            [&event_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(rows, 1);
}
