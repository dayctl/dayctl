use rusqlite::Connection;

pub(super) fn dump(connection: &Connection, table: &str) -> Vec<String> {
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
                "position",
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

pub(super) const PRESERVED: [&str; 7] = [
    "accounts",
    "calendars",
    "events",
    "external_event_links",
    "calendar_sync_state",
    "sync_outbox",
    "sync_conflicts",
];

pub(super) fn preserved(connection: &Connection) -> Vec<Vec<String>> {
    PRESERVED
        .iter()
        .map(|table| dump(connection, table))
        .collect()
}

pub(super) fn version(connection: &Connection) -> u32 {
    connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap()
}
