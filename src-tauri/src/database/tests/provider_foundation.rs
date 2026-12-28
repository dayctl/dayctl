mod constraints;
mod order;

use rusqlite::{Connection, params};
use uuid::Uuid;

use super::{TempDatabase, migrations, schema, seed_v4};
use crate::accounts::repository as accounts;
use crate::calendars::repository as calendars;
use crate::events::repository as events;

const GOOGLE_INSTANCE: &str = r#"{"id":"series_20261214","recurringEventId":"series","originalStartTime":{"dateTime":"2026-12-14T09:00:00Z"},"iCalUID":"uid"}"#;

fn populated() -> (TempDatabase, [String; 2]) {
    let fixture = schema(19);
    let mut connection = fixture.raw();
    let (event, google, calendar, link) = seed_v4(&mut connection);
    let caldav = Uuid::new_v4().to_string();
    let series = Uuid::new_v4().to_string();
    let remote_event = Uuid::new_v4().to_string();
    connection
        .execute_batch(&format!(
            "INSERT INTO accounts VALUES ('{caldav}', 'caldav', 'https://dav.example.test',
               'user', 'user@example.test', 'User', 'revoked', 'c', 'u');
             INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
               access_level, visible, sync_enabled, created_at, updated_at, remote_name,
               pending_name, rename_scope, rename_failed)
               VALUES ('dav', '{caldav}', 'https://dav.example.test/cal/', 'caldav', 'Crew',
               '#123456', 'writer', 0, 1, 'c', 'u', 'Team', 'Crew', 'shared', 0),
               ('dav-read', '{caldav}', 'https://dav.example.test/read/', 'caldav', 'Read',
               '#654321', 'reader', 1, 0, 'c', 'u', 'Read', NULL, NULL, 1);
             UPDATE calendars SET remote_name = 'Work', rename_scope = 'personal'
               WHERE id = '{calendar}';
             INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, created_at, updated_at)
               VALUES ('{remote_event}', 'dav', 'Remote', 1, '2026-12-14', '2026-12-15', 'c', 'u');
             INSERT INTO external_event_links (id, event_id, account_id, calendar_id,
               provider_event_id, etag, provider_payload, generation)
               VALUES ('{}', '{remote_event}', '{caldav}', 'dav', 'a.ics#20261214', 'e',
               '{{\"locked\":true,\"ical\":\"VALARM\"}}', 4);
             INSERT INTO series_masters VALUES ('{calendar}', 'series', '{{\"recurrence\":[\"RRULE:FREQ=WEEKLY\"]}}');
             INSERT INTO event_series (id, calendar_id, title, time_kind, starts, duration, rule,
               rdates, exdates, created_at, updated_at)
               VALUES ('{series}', 'local-personal', 'Local series', 'date', '2026-12-07', 1,
               'FREQ=DAILY;COUNT=5', '[]', '[]', 'c', 'u');
             INSERT INTO event_exceptions (series_id, position) VALUES ('{series}', '20261208');
             INSERT INTO event_reminders VALUES ('{event}', '[10]'), ('{calendar}/series', '[5]'),
               ('{series}/20261209', '[]');
             INSERT INTO reminder_deliveries VALUES ('delivery', '{event}', '{calendar}', 'T', 0,
               's', 'e', 1, 'snoozed', 1, 2, 1, 0);
             INSERT INTO reminder_state VALUES (1, 7, '[]');
             INSERT INTO calendar_default_reminders VALUES ('{calendar}', '[]');
             UPDATE sync_outbox SET base_etag = 'etag-1', base_payload = '{{}}',
               progress = '{{\"replaced\":true}}', status = 'retry', attempt_count = 2;",
            Uuid::new_v4(),
        ))
        .unwrap();
    connection
        .execute(
            "UPDATE external_event_links SET provider_payload = ?2 WHERE id = ?1",
            params![link, GOOGLE_INSTANCE],
        )
        .unwrap();
    drop(connection);
    (fixture, [google, caldav])
}

fn contents(connection: &Connection) -> Vec<(String, Vec<String>)> {
    let tables: Vec<String> = connection
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    tables
        .into_iter()
        .map(|table| {
            let mut statement = connection
                .prepare(&format!("SELECT * FROM {table} ORDER BY 1, 2"))
                .unwrap();
            let names: Vec<String> = statement.column_names().map(str::to_owned).collect();
            let rows = statement
                .query_map([], |row| {
                    names
                        .iter()
                        .enumerate()
                        .map(|(index, name)| Ok(format!("{name}={:?}", row.get_ref(index)?)))
                        .collect::<rusqlite::Result<Vec<_>>>()
                        .map(|values| values.join("|"))
                })
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap();
            (table, rows)
        })
        .collect()
}

fn with_position(tables: &[(String, Vec<String>)]) -> Vec<(String, Vec<String>)> {
    let mut tables = tables.to_vec();
    for (_, rows) in tables.iter_mut().filter(|(name, _)| name == "calendars") {
        for row in rows {
            row.push_str("|position=Null");
        }
    }
    tables
}

fn objects(connection: &Connection) -> Vec<String> {
    connection
        .prepare("SELECT type || ' ' || name || ' ' || tbl_name FROM sqlite_schema ORDER BY 1")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

#[test]
fn version_nineteen_keeps_every_row_and_object() {
    let (fixture, [google, caldav]) = populated();
    let before = contents(&fixture.raw());
    let objects_before = objects(&fixture.raw());
    for (table, rows) in &before {
        assert!(!rows.is_empty(), "{table} has no fixture rows");
    }

    migrations::migrate(&mut fixture.raw(), &migrations::MIGRATIONS[..20]).unwrap();
    assert_eq!(contents(&fixture.raw()), before);
    assert_eq!(objects(&fixture.raw()), objects_before);

    let database = fixture.open();
    let listed = database.with(accounts::list).unwrap();
    assert_eq!(listed.len(), 2);
    assert_eq!(database.with(calendars::list).unwrap().len(), 3);
    assert_eq!(database.with(events::list).unwrap().len(), 2);

    let connection = fixture.raw();
    let after = contents(&connection);
    assert!(
        with_position(&before)
            .iter()
            .all(|table| after.contains(table))
    );
    let added = after.len() - before.len();
    assert_eq!(added, 5);
    assert_eq!(
        after.iter().filter(|(_, rows)| rows.is_empty()).count(),
        added
    );
    let objects_after = objects(&connection);
    assert!(
        objects_before
            .iter()
            .all(|object| objects_after.contains(object))
    );
    let checks: (u32, i64, String) = connection
        .query_row(
            "SELECT (SELECT user_version FROM pragma_user_version),
             (SELECT count(*) FROM pragma_foreign_key_check),
             (SELECT group_concat(integrity_check) FROM pragma_integrity_check)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(
        checks,
        (migrations::MIGRATIONS.len() as u32, 0, "ok".to_owned())
    );

    connection
        .execute("DELETE FROM events WHERE calendar_id = 'dav'", [])
        .unwrap();
    connection
        .execute(
            "DELETE FROM accounts WHERE id IN (?1, ?2)",
            [&google, &caldav],
        )
        .unwrap();
    for table in [
        "external_event_links",
        "series_masters",
        "calendar_default_reminders",
    ] {
        let left: i64 = connection
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(left, 0, "{table} still follows its account");
    }
}
