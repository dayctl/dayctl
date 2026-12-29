use rusqlite::Connection;

use super::{TempDatabase, migrations, schema, seed_v4};
use crate::database::{Database, Error, backup, schema as definitions};
use crate::events::repository as events;

const RELEASED: usize = 22;

fn dump(connection: &Connection) -> Vec<String> {
    let tables: Vec<String> = connection
        .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table'
             AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'task%' ORDER BY name",
        )
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    let mut rows = Vec::new();
    for table in tables {
        let mut statement = connection
            .prepare(&format!("SELECT * FROM \"{table}\" ORDER BY 1, 2"))
            .unwrap();
        let width = statement.column_count();
        let mut found = statement.query([]).unwrap();
        while let Some(row) = found.next().unwrap() {
            let values: Vec<_> = (0..width)
                .map(|index| row.get_ref(index).unwrap())
                .collect();
            rows.push(format!("{table}: {values:?}"));
        }
    }
    rows
}

fn released() -> TempDatabase {
    let temp = schema(RELEASED);
    let mut connection = temp.raw();
    connection
        .pragma_update(None, "journal_mode", "WAL")
        .unwrap();
    seed_v4(&mut connection);
    temp
}

#[test]
fn an_upgrade_keeps_every_calendar_row_and_leaves_a_restorable_backup() {
    let temp = released();
    let writer = temp.raw();
    writer
        .execute(
            "UPDATE calendars SET name = 'Still in the log' WHERE is_default = 1",
            [],
        )
        .unwrap();
    let before = dump(&writer);
    assert!(before.len() > 3);

    let listed = temp.open().with(events::list).unwrap();
    assert_eq!(dump(&temp.raw()), before);

    let saved = backup::path(&temp.path(), RELEASED as u32);
    let copy = Connection::open(&saved).unwrap();
    let expected = definitions::reference(&migrations::MIGRATIONS[..RELEASED]).unwrap();
    definitions::validate_against(&copy, &expected).unwrap();
    assert_eq!(dump(&copy), before);
    drop((copy, writer));

    let restored = TempDatabase::new();
    std::fs::create_dir_all(restored.path().parent().unwrap()).unwrap();
    std::fs::copy(&saved, restored.path()).unwrap();
    assert_eq!(restored.open().with(events::list).unwrap(), listed);
    assert_eq!(dump(&restored.raw()), before);
}

#[cfg(unix)]
#[test]
fn a_backup_is_as_private_as_the_database() {
    use std::os::unix::fs::PermissionsExt;

    let temp = released();
    std::fs::set_permissions(temp.path(), std::fs::Permissions::from_mode(0o600)).unwrap();
    temp.open().with(events::list).unwrap();

    let saved = backup::path(&temp.path(), RELEASED as u32);
    let mode = std::fs::metadata(saved).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
}

#[test]
fn a_new_or_current_database_needs_no_backup() {
    let temp = TempDatabase::new();
    temp.open().with(events::list).unwrap();
    temp.open().with(events::list).unwrap();
    assert!(!temp.path().with_file_name("backups").exists());
}

#[test]
fn a_failed_backup_stops_the_upgrade() {
    let temp = released();
    std::fs::write(temp.path().with_file_name("backups"), b"in the way").unwrap();
    let before = dump(&temp.raw());

    assert!(matches!(
        Database::new(temp.path()).with(events::list),
        Err(Error::Backup)
    ));
    let version: u32 = temp
        .raw()
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, RELEASED as u32);
    assert_eq!(dump(&temp.raw()), before);
}
