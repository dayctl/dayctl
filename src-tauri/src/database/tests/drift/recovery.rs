use super::*;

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
