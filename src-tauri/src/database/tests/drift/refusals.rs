use super::*;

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
    let fixture = super::super::schema(migrations::MIGRATIONS.len());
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
fn foreign_key_violations_stop_both_rebuilding_migrations_before_they_commit() {
    let orphan = "PRAGMA foreign_keys = OFF;
                  UPDATE events SET calendar_id = 'no-such-calendar';";
    for (version, mut connection, _keep) in [
        {
            let database = super::super::schema(8);
            super::super::seed_v4(&mut database.raw());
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
