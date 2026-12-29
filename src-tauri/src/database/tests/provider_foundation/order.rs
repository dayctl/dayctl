use super::*;

#[test]
fn version_twenty_one_keeps_groups_answers_and_imports() {
    let (fixture, _) = populated();
    let group = Uuid::new_v4().to_string();
    let mut connection = fixture.raw();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..21]).unwrap();
    connection
        .execute_batch(&format!(
            "INSERT INTO calendar_groups VALUES ('{group}', 'Crew', 3, 1, 0);
             INSERT INTO calendar_group_members VALUES ('dav', '{group}');
             INSERT INTO account_permissions SELECT id, 1, '[\"me@example.test\"]' FROM accounts;
             INSERT INTO event_responses SELECT id, 1, 'tentative', 0, '{{}}', 'outdated', 'c'
               FROM events;
             INSERT INTO imported_events SELECT calendar_id, 'uid-' || id, id FROM events;"
        ))
        .unwrap();
    let before = contents(&connection);
    for (table, rows) in &before {
        assert!(!rows.is_empty(), "{table} has no fixture rows");
    }
    drop(connection);

    let calendars = fixture.open().with(calendars::list).unwrap();
    assert_eq!(calendars.len(), 3);
    let grouped: Vec<_> = calendars
        .iter()
        .filter(|calendar| calendar.group_id.as_ref() == Some(&group))
        .collect();
    assert_eq!(grouped.len(), 1);
    assert_eq!(grouped[0].id, "dav");

    let connection = fixture.raw();
    let after: Vec<_> = contents(&connection)
        .into_iter()
        .filter(|(table, _)| !table.starts_with("task"))
        .collect();
    assert_eq!(after, with_position(&before));
    let checks: (u32, i64, String) = connection
        .query_row(
            "SELECT (SELECT user_version FROM pragma_user_version),
             (SELECT count(*) FROM pragma_foreign_key_check),
             (SELECT group_concat(integrity_check) FROM pragma_integrity_check)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(checks, (23, 0, "ok".to_owned()));
}
