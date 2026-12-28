use super::*;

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
    assert_eq!(super::super::defaults(&database), vec!["local-personal"]);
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
