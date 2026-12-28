use super::*;

#[test]
fn every_published_baseline_and_healthy_version_upgrades_to_the_canonical_schema() {
    for version in 0..=migrations::MIGRATIONS.len() {
        let fixture = super::super::schema(version);
        Database::new(fixture.path()).with(|_| Ok(())).unwrap();

        assert_healthy(&fixture.raw());
    }
}

#[test]
fn the_released_version_eight_account_table_is_a_supported_source() {
    let fixture = legacy(12);
    let released = super::super::schema(8);
    let create: String = released
        .raw()
        .query_row(
            "SELECT sql FROM sqlite_master WHERE name = 'accounts'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    fixture
        .database
        .raw()
        .execute_batch(&format!(
            "PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;
             CREATE TEMP TABLE kept AS SELECT * FROM accounts;
             DROP TRIGGER account_provider_immutable_with_calendars;
             DROP TABLE accounts;
             {create};
             INSERT INTO accounts SELECT * FROM kept;"
        ))
        .unwrap();
    let before = identities(&fixture.database.raw(), 12);

    Database::new(fixture.database.path())
        .with(|_| Ok(()))
        .unwrap();

    assert_eq!(identities(&fixture.database.raw(), 12), before);
    assert_healthy(&fixture.database.raw());
}

#[test]
fn recovery_stays_on_version_thirteen_when_a_later_migration_changes_the_schema() {
    let mut list = migrations::MIGRATIONS.to_vec();
    list.push("ALTER TABLE accounts ADD COLUMN nickname TEXT;");
    let fixture = legacy(12);
    let mut connection = fixture.database.raw();

    migrations::migrate(&mut connection, &list).unwrap();

    assert_eq!(stored_version(&connection) as usize, list.len());
    assert!(has_column(&connection, "accounts", "provider_authority"));
    let latest = crate::database::schema::reference(&list).unwrap();
    crate::database::schema::validate_against(&connection, &latest).unwrap();
}
