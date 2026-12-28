use super::*;

#[test]
fn upgrades_older_schemas_and_rolls_back_failed_migrations() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let first = migrations::MIGRATIONS[0];
    migrations::migrate(&mut connection, &[first]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO events (id, title, all_day, starts_at, ends_at, created_at, updated_at)
             VALUES (?1, 'Old', 0, '2026-12-17T23:00:00.000Z', '2026-12-19T01:00:00.000Z', 'created', 'updated')",
            [&event_id],
        )
        .unwrap();
    let original_timestamps: (String, String) = connection
        .query_row(
            "SELECT created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();

    let broken = "CREATE TABLE partial (id TEXT); INSERT INTO nowhere VALUES (1);";
    assert!(migrations::migrate(&mut connection, &[first, broken]).is_err());
    let tables: u32 = connection
        .query_row(
            "SELECT count(*) FROM sqlite_schema WHERE name = 'partial'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tables, 0);

    let next = migrations::MIGRATIONS[1];
    migrations::migrate(&mut connection, &[first, next]).unwrap();
    migrations::migrate(&mut connection, &[first, next]).unwrap();
    let migrated = list(&mut connection).unwrap();
    assert_eq!(migrated.len(), 1);
    assert_eq!(migrated[0].id, event_id);
    assert_eq!(migrated[0].calendar_id, "local-personal");
    assert_eq!(migrated[0].content.title, "Old");
    assert_eq!(migrated[0].content.starts_at, timed("Old").starts_at);
    assert_eq!(migrated[0].content.ends_at, timed("Old").ends_at);
    let default_calendar: (String, bool) = connection
        .query_row(
            "SELECT name, is_default FROM calendars WHERE id = 'local-personal'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(default_calendar, ("Personal".to_owned(), true));
    let migrated_timestamps: (String, String) = connection
        .query_row(
            "SELECT created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(migrated_timestamps, original_timestamps);
    let foreign_keys: bool = connection
        .pragma_query_value(None, "foreign_keys", |row| row.get(0))
        .unwrap();
    assert!(foreign_keys);
}

#[test]
fn outbox_processing_migration_preserves_pending_operations() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..3]).unwrap();
    connection.execute(
        "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
         VALUES ('11111111-1111-4111-8111-111111111111', 'google', 'subject', 'a@example.com', 'connected', 'now', 'now')",
        [],
    ).unwrap();
    connection.execute(
        "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, created_at, updated_at)
         VALUES ('remote-cal', '11111111-1111-4111-8111-111111111111', 'remote', 'google', 'Remote', '#123456', 'writer', 'now', 'now')",
        [],
    ).unwrap();
    connection.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation, status, created_at, updated_at)
         VALUES ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'remote-cal', 'event', 'create', '{}', 'pending', 'now', 'now')",
        [],
    ).unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..4]).unwrap();
    let (status, attempts): (String, u32) = connection.query_row(
        "SELECT status, attempt_count FROM sync_outbox WHERE id = '22222222-2222-4222-8222-222222222222'",
        [], |row| Ok((row.get(0)?, row.get(1)?)),
    ).unwrap();
    assert_eq!((status.as_str(), attempts), ("pending", 0));
    assert!(
        connection
            .execute("UPDATE sync_outbox SET status = 'processing'", [])
            .is_ok()
    );
}

#[test]
fn upgrades_previous_cal_database_with_personal_default_and_existing_event_membership() {
    let temp = TempDatabase::new();
    std::fs::create_dir_all(temp.path().parent().unwrap()).unwrap();
    let mut connection = temp.raw();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..4]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection.execute(
        "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
         VALUES (?1, 'local-personal', 'Preserved', 0, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', 'created', 'updated')",
        [&event_id],
    ).unwrap();
    connection
        .execute("UPDATE calendars SET is_default = 0", [])
        .unwrap();
    drop(connection);

    let database = temp.open();
    let calendars = database.with(crate::calendars::repository::list).unwrap();
    assert_eq!(calendars.len(), 1);
    assert_eq!(calendars[0].id, "local-personal");
    assert_eq!(calendars[0].name, "Personal");
    assert!(calendars[0].is_default);
    let event = database.with(list).unwrap().pop().unwrap();
    assert_eq!(event.id, event_id);
    assert_eq!(event.calendar_id, "local-personal");
}

#[test]
fn calendar_migration_failure_preserves_the_previous_schema_and_events() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let first = migrations::MIGRATIONS[0];
    migrations::migrate(&mut connection, &[first]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO events (id, title, all_day, starts_at, ends_at, created_at, updated_at)
             VALUES (?1, 'Keep', 0, '2026-12-17T09:00:00Z', '2026-12-17T10:00:00Z', 'created', 'updated')",
            [&event_id],
        )
        .unwrap();
    connection
        .execute_batch("CREATE TABLE calendars (collision TEXT);")
        .unwrap();

    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 1);
    let event: (String, String, String) = connection
        .query_row(
            "SELECT title, created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(
        event,
        (
            "Keep".to_owned(),
            "created".to_owned(),
            "updated".to_owned()
        )
    );
    let accounts_exist: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = 'accounts')",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(!accounts_exist);
}
