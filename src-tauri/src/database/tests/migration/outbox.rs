use super::*;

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
