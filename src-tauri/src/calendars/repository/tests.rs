use super::external::*;
use super::*;

#[test]
fn unsent_changes_survive_lost_access_until_they_are_discarded() {
    let mut connection = Connection::open_in_memory().unwrap();
    crate::database::migrations::migrate(&mut connection, crate::database::migrations::MIGRATIONS)
        .unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let account = "11111111-1111-4111-8111-111111111111";
    let calendar = "22222222-2222-4222-8222-222222222222";
    connection
        .execute_batch(&format!(
            "INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at)
                 VALUES ('{account}', 'google', '', 'user', 'user@example.test', 'connected', 'now', 'now');
                 INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, is_default, visible, sync_enabled, created_at, updated_at)
                 VALUES ('{calendar}', '{account}', 'remote', 'google', 'Shared', '#123456', 'writer', 0, 1, 1, 'now', 'now');"
        ))
        .unwrap();
    let input = |title: &str| crate::events::model::EventInput {
        calendar_id: Some(calendar.into()),
        title: title.into(),
        all_day: true,
        starts_at: "2026-12-20".into(),
        ends_at: "2026-12-21".into(),
        location: None,
        description: None,
    };
    crate::events::repository::create(&mut connection, input("Unsent")).unwrap();
    crate::events::repository::create(&mut connection, input("Synced")).unwrap();
    connection
        .execute_batch(
            "DELETE FROM sync_outbox WHERE event_id = (SELECT id FROM events WHERE title = 'Synced')",
        )
        .unwrap();
    assert!(discard_inaccessible(&mut connection, calendar).is_err());

    connection
        .execute_batch("UPDATE calendars SET sync_enabled = 0 WHERE source = 'google'")
        .unwrap();
    forget_inaccessible(&connection, account).unwrap();
    let titles = |connection: &Connection| -> Vec<String> {
        connection
            .prepare("SELECT title FROM events")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    };
    assert_eq!(titles(&connection), ["Unsent"]);
    discard_inaccessible(&mut connection, calendar).unwrap();
    assert!(titles(&connection).is_empty());
}
