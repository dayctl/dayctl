use super::*;

#[test]
fn accounts_and_calendars_must_still_agree_on_a_known_provider() {
    let (fixture, [google, _]) = populated();
    fixture.open().with(calendars::list).unwrap();
    let connection = fixture.raw();
    let account = |provider: &str| {
        let id = Uuid::new_v4().to_string();
        connection
            .execute(
                "INSERT INTO accounts VALUES (?1, ?2, '', 's', 'a@example.test', NULL, 'connected', 'c', 'u')",
                [&id, provider],
            )
            .map(|_| id)
    };
    let calendar = |account: Option<&str>, remote: Option<&str>, source: &str| {
        connection.execute(
            "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
             access_level, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'N', '#123456', 'reader', 'c', 'u')",
            params![Uuid::new_v4().to_string(), account, remote, source],
        )
    };

    for provider in ["local", "yahoo", "", "Google"] {
        assert!(account(provider).is_err(), "{provider}");
    }
    let outlook = account("outlook").unwrap();
    let ics = account("ics").unwrap();
    calendar(Some(&outlook), Some("remote"), "outlook").unwrap();
    calendar(Some(&ics), Some("remote"), "ics").unwrap();

    assert!(calendar(Some(&outlook), Some("other"), "google").is_err());
    assert!(calendar(Some(&google), Some("other"), "outlook").is_err());
    assert!(calendar(Some(&outlook), Some("other"), "yahoo").is_err());
    assert!(calendar(Some(&outlook), Some("remote"), "outlook").is_err());
    assert!(calendar(Some(&outlook), None, "outlook").is_err());
    assert!(calendar(None, Some("other"), "ics").is_err());
    assert!(calendar(Some(&ics), Some("other"), "local").is_err());
    assert!(calendar(Some("missing"), Some("other"), "ics").is_err());
    for change in [
        "UPDATE accounts SET provider = 'ics' WHERE provider = 'outlook'",
        "UPDATE calendars SET source = 'ics' WHERE source = 'outlook'",
    ] {
        assert!(connection.execute(change, []).is_err(), "{change}");
    }
}

#[test]
fn a_failed_foundation_migration_leaves_version_nineteen_untouched() {
    for damage in [
        "CREATE TABLE calendars_v20 (blocker TEXT, other TEXT) STRICT;",
        "PRAGMA foreign_keys = OFF; UPDATE events SET calendar_id = 'missing';",
    ] {
        let (fixture, _) = populated();
        let mut connection = fixture.raw();
        connection.execute_batch(damage).unwrap();
        connection
            .pragma_update(None, "foreign_keys", true)
            .unwrap();
        let before = (contents(&connection), objects(&connection));

        assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());

        assert_eq!((contents(&connection), objects(&connection)), before);
        let state: (u32, bool) = connection
            .query_row(
                "SELECT (SELECT user_version FROM pragma_user_version),
                 (SELECT foreign_keys FROM pragma_foreign_keys)",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(state, (19, true));
    }
}
