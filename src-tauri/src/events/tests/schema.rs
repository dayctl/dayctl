mod upgrades;

use super::*;

#[test]
fn schema_rejects_inconsistent_rows() {
    let temp = TempDatabase::new();
    temp.open().with(list).unwrap();

    let result = temp.raw().execute(
        "INSERT INTO events (id, title, all_day, start_date, end_date, created_at, updated_at)
         VALUES (?1, 'x', 1, '2026-01-02', '2026-01-02', 'now', 'now')",
        [Uuid::new_v4().to_string()],
    );

    assert!(result.is_err());
}

#[test]
fn refuses_newer_and_corrupt_databases_without_replacing_them() {
    let temp = TempDatabase::new();
    temp.open().with(list).unwrap();
    temp.raw().pragma_update(None, "user_version", 99).unwrap();
    assert!(matches!(
        temp.open().with(list),
        Err(Error::UnsupportedSchema)
    ));

    let corrupt = TempDatabase::new();
    std::fs::create_dir_all(corrupt.path().parent().unwrap()).unwrap();
    std::fs::write(corrupt.path(), b"not a database, keep me").unwrap();
    let database = corrupt.open();
    assert!(matches!(database.with(list), Err(Error::Storage)));
    assert_eq!(
        std::fs::read(corrupt.path()).unwrap(),
        b"not a database, keep me"
    );

    std::fs::remove_file(corrupt.path()).unwrap();
    assert_eq!(database.with(list).unwrap(), vec![]);
}

#[test]
fn configures_the_connection() {
    let temp = TempDatabase::new();

    temp.open()
        .with(|connection| {
            let mode: String =
                connection.pragma_query_value(None, "journal_mode", |row| row.get(0))?;
            let foreign_keys: bool =
                connection.pragma_query_value(None, "foreign_keys", |row| row.get(0))?;
            assert_eq!(mode, "wal");
            assert!(foreign_keys);
            Ok(())
        })
        .unwrap();
}
