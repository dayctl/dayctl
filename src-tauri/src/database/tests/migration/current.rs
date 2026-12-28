use super::*;

#[test]
fn fresh_database_uses_personal_and_reopens() {
    let fixture = TempDatabase::new();
    let listed = fixture.open().with(calendars::list).unwrap();
    assert_eq!(
        (listed[0].id.as_str(), listed[0].name.as_str()),
        ("local-personal", "Personal")
    );
    assert!(listed[0].is_default);
    assert!(fixture.open().with(events::list).unwrap().is_empty());
}

#[test]
fn every_historical_schema_upgrades_to_current_and_reopens() {
    for historical in 1..=migrations::MIGRATIONS.len() {
        let fixture = schema(historical);
        fixture.open().with(calendars::list).unwrap();
        assert_eq!(
            version(&fixture.raw()) as usize,
            migrations::MIGRATIONS.len()
        );
        assert!(fixture.open().with(events::list).is_ok());
    }
}

#[test]
fn a_newer_schema_is_refused_unchanged_instead_of_listing_empty_data() {
    let fixture = schema(migrations::MIGRATIONS.len());
    let event_id = Uuid::new_v4().to_string();
    fixture
        .open()
        .with(|connection| {
            connection.execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, 'local-personal', 'Kept', 0, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', 'created', 'updated')",
                [&event_id],
            )?;
            Ok(())
        })
        .unwrap();
    let newer = migrations::MIGRATIONS.len() as u32 + 1;
    fixture
        .raw()
        .pragma_update(None, "user_version", newer)
        .unwrap();

    let opened = fixture.open();
    assert!(matches!(
        opened.with(events::list),
        Err(crate::database::error::Error::UnsupportedSchema)
    ));
    assert_eq!(version(&fixture.raw()), newer);
    let rows: i64 = fixture
        .raw()
        .query_row(
            "SELECT COUNT(*) FROM events WHERE id = ?1",
            [&event_id],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(rows, 1);
}
