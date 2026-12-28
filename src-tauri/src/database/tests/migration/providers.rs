use super::*;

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
        crate::calendars::model::CalendarSource::Provider(crate::providers::ProviderId::Caldav)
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
