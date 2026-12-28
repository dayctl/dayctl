use super::*;

#[test]
fn recurrence_migrations_preserve_existing_rows_and_roll_back_on_failure() {
    let fixture = schema(9);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    let before = preserved(&connection);

    connection
        .execute_batch("CREATE TABLE event_exceptions (blocker TEXT);")
        .unwrap();
    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    assert_eq!(version(&connection), 9);
    assert!(connection.prepare("SELECT 1 FROM event_series").is_err());

    connection
        .execute_batch("DROP TABLE event_exceptions;")
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    assert_eq!(preserved(&connection), before);
}

#[test]
fn schedule_migration_upgrades_version_ten_and_rolls_back_on_failure() {
    let fixture = schema(10);
    let mut connection = fixture.raw();
    seed_v4(&mut connection);
    let before = preserved(&connection);

    connection
        .execute_batch("CREATE INDEX event_series_calendar ON events(calendar_id);")
        .unwrap();
    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    assert_eq!(version(&connection), 10);
    assert!(
        connection
            .prepare("SELECT event_id FROM event_series")
            .is_ok()
    );

    connection
        .execute_batch("DROP INDEX event_series_calendar;")
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    assert_eq!(version(&connection) as usize, migrations::MIGRATIONS.len());
    assert!(
        connection
            .prepare("SELECT time_kind FROM event_series")
            .is_ok()
    );
    assert_eq!(preserved(&connection), before);
}
