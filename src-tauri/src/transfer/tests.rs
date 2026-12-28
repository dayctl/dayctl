mod synced;
mod tables;

mod fixture;
use fixture::FILE;

use super::table::TableLimits;
use crate::events::portable::Match;
use crate::providers::icalendar::MAX_FEED_BYTES;
use chrono_tz::Europe::Prague;
use rusqlite::Connection;

use super::importing::*;
use super::*;
use crate::calendars::model::NewLocalCalendar;
use crate::database::migrations::{MIGRATIONS, migrate};

const REMOTE: &str = "22222222-2222-4222-8222-222222222222";

fn database() -> (Connection, String) {
    let mut connection = Connection::open_in_memory().unwrap();
    migrate(&mut connection, MIGRATIONS).unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let id = local(&mut connection, "Target");
    (connection, id)
}

fn local(connection: &mut Connection, name: &str) -> String {
    let input = NewLocalCalendar {
        name: name.into(),
        color: "#112233".into(),
    };
    crate::calendars::repository::create_local(connection, input)
        .unwrap()
        .id
}

fn remote(connection: &Connection) {
    connection
        .execute_batch(
            "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status,
               created_at, updated_at)
             VALUES ('11111111-1111-4111-8111-111111111111', 'google', '', 'user-1', 'user@example.test', 'connected', '2026-12-01T00:00:00Z',
               '2026-12-01T00:00:00Z');
             INSERT INTO calendars (id, account_id, name, color, source, access_level,
               provider_calendar_id, is_default, visible, sync_enabled, created_at, updated_at)
             VALUES ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Remote', '#123456', 'google', 'owner', 'remote', 0, 1, 1,
               '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');",
        )
        .unwrap();
}

fn planned(connection: &Connection, calendar: &str, bytes: &[u8]) -> Plan {
    let state = ImportState::default();
    let opened = open(&state, bytes, Prague).unwrap();
    let mapping = opened.table.map(|table| table.mapping);
    plan(
        &state,
        connection,
        &opened.token,
        calendar,
        mapping.as_ref(),
        Prague,
    )
    .unwrap()
}

fn import(connection: &mut Connection, calendar: &str, bytes: &[u8]) -> ImportResult {
    let plan = planned(connection, calendar, bytes);
    apply(connection, calendar, plan, false, false, Prague).unwrap()
}

fn series(connection: &Connection, calendar: &str, uid: &str) -> crate::events::series::Series {
    let id: String = connection
        .query_row(
            "SELECT event_id FROM imported_events WHERE calendar_id = ?1 AND uid = ?2",
            [calendar, uid],
            |row| row.get(0),
        )
        .unwrap();
    crate::events::series::read(connection, calendar, &id).unwrap()
}

#[test]
fn a_calendar_file_keeps_its_series_and_never_repeats_itself() {
    let (mut connection, calendar) = database();
    let shown = preview(planned(&connection, &calendar, FILE.as_bytes()), Prague);
    assert_eq!((shown.new_count, shown.skipped_count), (3, 1));
    assert_eq!((shown.guest_count, shown.synced), (1, false));
    assert_eq!(shown.skipped[0].label, "Broken");

    assert_eq!(
        import(&mut connection, &calendar, FILE.as_bytes()).imported,
        3
    );
    assert_eq!(
        import(&mut connection, &calendar, FILE.as_bytes()).imported,
        0
    );

    let standup = series(&connection, &calendar, "daily@example.test");
    assert_eq!(
        standup.recurrence.rule.as_deref(),
        Some("FREQ=DAILY;COUNT=10")
    );
    assert_eq!(standup.recurrence.exdates.len(), 1);
    assert_eq!(standup.exceptions.len(), 1);
    let changed = standup.exceptions[0].replacement.as_ref().unwrap();
    assert_eq!(changed.details.title, "Late standup");

    let other = local(&mut connection, "Other");
    for format in [Format::Ics, Format::Csv] {
        let exported = export(&connection, &calendar, format, Prague).unwrap();
        assert_eq!((exported.count, exported.skipped), (3, 0));
        assert_eq!(
            import(&mut connection, &calendar, &exported.content).imported,
            0
        );
        if format == Format::Ics {
            let text = String::from_utf8(exported.content.clone()).unwrap();
            assert!(text.contains("BEGIN:VTIMEZONE"));
            assert_eq!(import(&mut connection, &other, text.as_bytes()).imported, 3);
        }
    }
    let copied = series(&connection, &other, "daily@example.test");
    assert_eq!(copied.schedule, standup.schedule);
    assert_eq!(copied.recurrence, standup.recurrence);
    assert_eq!(copied.exceptions, standup.exceptions);
    let title: String = connection
        .query_row(
            "SELECT title FROM events WHERE calendar_id = ?1",
            [&other],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(title, "Lunch, then coffee");
}

#[test]
fn an_event_that_looks_the_same_waits_for_a_choice() {
    let (mut connection, calendar) = database();
    import(&mut connection, &calendar, FILE.as_bytes());
    let renamed = FILE.replace("single@example.test", "another@example.test");
    let plan = planned(&connection, &calendar, renamed.as_bytes());
    let shown = preview(plan, Prague);
    assert_eq!((shown.similar_count, shown.existing_count), (1, 2));
    assert_eq!(
        import(&mut connection, &calendar, renamed.as_bytes()).imported,
        0
    );
    let plan = planned(&connection, &calendar, renamed.as_bytes());
    let result = apply(&mut connection, &calendar, plan, true, false, Prague).unwrap();
    assert_eq!(result.imported, 1);
}
