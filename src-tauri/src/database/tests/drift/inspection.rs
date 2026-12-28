use crate::database::migrations;
use rusqlite::Connection;

pub(super) const IDENTITY_QUERIES: [&str; 9] = [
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

pub(super) fn has_column(connection: &Connection, table: &str, column: &str) -> bool {
    connection
        .query_row(
            &format!("SELECT count(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
            [column],
            |row| row.get::<_, i64>(0),
        )
        .unwrap()
        > 0
}

pub(super) fn trigger_names(connection: &Connection) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

pub(super) fn identities(connection: &Connection, version: usize) -> Vec<Vec<String>> {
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

pub(super) fn assert_healthy(connection: &Connection) {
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

pub(super) fn schema_text(connection: &Connection) -> Vec<String> {
    let mut statement = connection
        .prepare("SELECT type || ':' || name || ':' || sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

pub(super) fn stored_version(connection: &Connection) -> u32 {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap()
}
