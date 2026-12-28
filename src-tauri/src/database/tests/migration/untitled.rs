use super::*;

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
