use std::path::PathBuf;
use std::time::Instant;

use serde_json::Value;
use uuid::Uuid;

use super::model::EventInput;
use super::repository::{create, delete, list, update};
use super::validation::{validate_event, validate_id};
use crate::database::{Database, Error, migrations};

struct TempDatabase(PathBuf);

impl TempDatabase {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("dayctl-test-{}", Uuid::new_v4())))
    }

    fn path(&self) -> PathBuf {
        self.0.join("nested").join("events.sqlite3")
    }

    fn open(&self) -> Database {
        Database::new(self.path())
    }

    fn raw(&self) -> rusqlite::Connection {
        rusqlite::Connection::open(self.path()).unwrap()
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn timed(title: &str) -> EventInput {
    EventInput {
        title: title.to_owned(),
        starts_at: "2026-12-17T23:00:00.000Z".to_owned(),
        ends_at: "2026-12-19T01:00:00.000Z".to_owned(),
        ..EventInput::default()
    }
}

fn all_day() -> EventInput {
    EventInput {
        title: "Trip".to_owned(),
        all_day: true,
        starts_at: "2026-12-17".to_owned(),
        ends_at: "2026-12-20".to_owned(),
        location: Some("Brno".to_owned()),
        ..EventInput::default()
    }
}

#[test]
fn persists_changes_across_reopening_with_stable_ids() {
    let temp = TempDatabase::new();
    let text = "Žluťoučký 🐎 '); DROP TABLE events;--";

    let (first, second) = {
        let database = temp.open();
        assert_eq!(database.with(list).unwrap(), vec![]);
        let first = database.with(|c| create(c, timed(text))).unwrap();
        let second = database.with(|c| create(c, all_day())).unwrap();
        (first, second)
    };
    assert_ne!(first.id, second.id);
    validate_id(&first.id).unwrap();
    assert_eq!(first.content, timed(text));
    assert_eq!(second.content, all_day());

    let database = temp.open();
    let updated = database.with(|c| update(c, &first.id, all_day())).unwrap();
    assert_eq!(updated.id, first.id);
    let back = database
        .with(|c| update(c, &first.id, timed("Back")))
        .unwrap();
    assert_eq!(back.content, timed("Back"));
    drop(database);

    let database = temp.open();
    database.with(|c| delete(c, &first.id)).unwrap();
    drop(database);

    assert_eq!(temp.open().with(list).unwrap(), vec![second]);
}

#[test]
fn failed_mutations_leave_records_untouched() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let event = database.with(|c| create(c, timed("Keep"))).unwrap();
    let missing = Uuid::new_v4().to_string();

    assert!(matches!(
        database.with(|c| update(c, &event.id, timed(" "))),
        Err(Error::Invalid(_))
    ));
    assert!(matches!(
        database.with(|c| update(c, &missing, timed("Other"))),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        database.with(|c| delete(c, &missing)),
        Err(Error::NotFound)
    ));
    assert!(matches!(
        database.with(|c| delete(c, "1 OR 1=1")),
        Err(Error::Invalid(_))
    ));

    temp.raw()
        .execute_batch(
            "CREATE TRIGGER fail AFTER UPDATE ON events BEGIN SELECT RAISE(ABORT, 'no'); END;",
        )
        .unwrap();
    assert!(matches!(
        database.with(|c| update(c, &event.id, timed("Lost"))),
        Err(Error::Storage)
    ));
    assert_eq!(database.with(list).unwrap(), vec![event]);
}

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
fn upgrades_older_schemas_and_rolls_back_failed_migrations() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let first = migrations::MIGRATIONS[0];
    migrations::migrate(&mut connection, &[first]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO events (id, title, all_day, starts_at, ends_at, created_at, updated_at)
             VALUES (?1, 'Old', 0, '2026-12-17T23:00:00.000Z', '2026-12-19T01:00:00.000Z', 'created', 'updated')",
            [&event_id],
        )
        .unwrap();
    let original_timestamps: (String, String) = connection
        .query_row(
            "SELECT created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();

    let broken = "CREATE TABLE partial (id TEXT); INSERT INTO nowhere VALUES (1);";
    assert!(migrations::migrate(&mut connection, &[first, broken]).is_err());
    let tables: u32 = connection
        .query_row(
            "SELECT count(*) FROM sqlite_schema WHERE name = 'partial'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tables, 0);

    let next = migrations::MIGRATIONS[1];
    migrations::migrate(&mut connection, &[first, next]).unwrap();
    migrations::migrate(&mut connection, &[first, next]).unwrap();
    let migrated = list(&mut connection).unwrap();
    assert_eq!(migrated.len(), 1);
    assert_eq!(migrated[0].id, event_id);
    assert_eq!(migrated[0].calendar_id, "local-personal");
    assert_eq!(migrated[0].content.title, "Old");
    assert_eq!(migrated[0].content.starts_at, timed("Old").starts_at);
    assert_eq!(migrated[0].content.ends_at, timed("Old").ends_at);
    let default_calendar: (String, bool) = connection
        .query_row(
            "SELECT name, is_default FROM calendars WHERE id = 'local-personal'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(default_calendar, ("Personal".to_owned(), true));
    let migrated_timestamps: (String, String) = connection
        .query_row(
            "SELECT created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap();
    assert_eq!(migrated_timestamps, original_timestamps);
    let foreign_keys: bool = connection
        .pragma_query_value(None, "foreign_keys", |row| row.get(0))
        .unwrap();
    assert!(foreign_keys);
}

#[test]
fn outbox_processing_migration_preserves_pending_operations() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..3]).unwrap();
    connection.execute(
        "INSERT INTO accounts (id, provider, provider_subject, email, status, created_at, updated_at)
         VALUES ('11111111-1111-4111-8111-111111111111', 'google', 'subject', 'a@example.com', 'connected', 'now', 'now')",
        [],
    ).unwrap();
    connection.execute(
        "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, created_at, updated_at)
         VALUES ('remote-cal', '11111111-1111-4111-8111-111111111111', 'remote', 'google', 'Remote', '#123456', 'writer', 'now', 'now')",
        [],
    ).unwrap();
    connection.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation, status, created_at, updated_at)
         VALUES ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'remote-cal', 'event', 'create', '{}', 'pending', 'now', 'now')",
        [],
    ).unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..4]).unwrap();
    let (status, attempts): (String, u32) = connection.query_row(
        "SELECT status, attempt_count FROM sync_outbox WHERE id = '22222222-2222-4222-8222-222222222222'",
        [], |row| Ok((row.get(0)?, row.get(1)?)),
    ).unwrap();
    assert_eq!((status.as_str(), attempts), ("pending", 0));
    assert!(
        connection
            .execute("UPDATE sync_outbox SET status = 'processing'", [])
            .is_ok()
    );
}

#[test]
fn writable_google_calendar_can_become_the_default_creation_target() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "default-subject",
                "person@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work-calendar".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let google_calendar = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.source == crate::calendars::model::CalendarSource::Google)
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::update_presentation(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id: google_calendar.id.clone(),
                    name: None,
                    color: None,
                    visible: None,
                    is_default: Some(true),
                },
            )
        })
        .unwrap();
    let event = database
        .with(|connection| create(connection, timed("Uses selected default")))
        .unwrap();
    assert_eq!(event.calendar_id, google_calendar.id);
    assert_eq!(
        database
            .with(|connection| connection
                .query_row(
                    "SELECT count(*) FROM sync_outbox WHERE event_id = ?1",
                    [&event.id],
                    |row| row.get::<_, u32>(0)
                )
                .map_err(Into::into))
            .unwrap(),
        1
    );
}

#[test]
fn upgrades_previous_cal_database_with_personal_default_and_existing_event_membership() {
    let temp = TempDatabase::new();
    std::fs::create_dir_all(temp.path().parent().unwrap()).unwrap();
    let mut connection = temp.raw();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..4]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection.execute(
        "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
         VALUES (?1, 'local-personal', 'Preserved', 0, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', 'created', 'updated')",
        [&event_id],
    ).unwrap();
    connection
        .execute("UPDATE calendars SET is_default = 0", [])
        .unwrap();
    drop(connection);

    let database = temp.open();
    let calendars = database.with(crate::calendars::repository::list).unwrap();
    assert_eq!(calendars.len(), 1);
    assert_eq!(calendars[0].id, "local-personal");
    assert_eq!(calendars[0].name, "Personal");
    assert!(calendars[0].is_default);
    let event = database.with(list).unwrap().pop().unwrap();
    assert_eq!(event.id, event_id);
    assert_eq!(event.calendar_id, "local-personal");
}

#[test]
fn access_role_change_moves_unwritable_default_back_to_local_personal() {
    let database = TempDatabase::new().open();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(
                connection,
                "permission-subject",
                "person@example.com",
                None,
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let google = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.source == crate::calendars::model::CalendarSource::Google)
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::update_presentation(
                connection,
                crate::calendars::model::CalendarUpdate {
                    id: google.id,
                    name: None,
                    color: None,
                    visible: None,
                    is_default: Some(true),
                },
            )
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Reader,
                    color: None,
                }],
            )
        })
        .unwrap();
    let calendars = database.with(crate::calendars::repository::list).unwrap();
    assert!(
        calendars
            .iter()
            .any(|calendar| { calendar.id == "local-personal" && calendar.is_default })
    );
    let created = database
        .with(|connection| create(connection, timed("Personal")))
        .unwrap();
    assert_eq!(created.calendar_id, "local-personal");
}

#[test]
fn calendar_migration_failure_preserves_the_previous_schema_and_events() {
    let mut connection = rusqlite::Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    let first = migrations::MIGRATIONS[0];
    migrations::migrate(&mut connection, &[first]).unwrap();
    let event_id = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO events (id, title, all_day, starts_at, ends_at, created_at, updated_at)
             VALUES (?1, 'Keep', 0, '2026-12-17T09:00:00Z', '2026-12-17T10:00:00Z', 'created', 'updated')",
            [&event_id],
        )
        .unwrap();
    connection
        .execute_batch("CREATE TABLE calendars (collision TEXT);")
        .unwrap();

    assert!(migrations::migrate(&mut connection, migrations::MIGRATIONS).is_err());
    let version: u32 = connection
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 1);
    let event: (String, String, String) = connection
        .query_row(
            "SELECT title, created_at, updated_at FROM events WHERE id = ?1",
            [&event_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(
        event,
        (
            "Keep".to_owned(),
            "created".to_owned(),
            "updated".to_owned()
        )
    );
    let accounts_exist: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name = 'accounts')",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(!accounts_exist);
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

#[test]
fn matches_the_typescript_validation_fixtures() {
    let fixtures: Value = serde_json::from_str(include_str!(
        "../../../src/features/events/utils/eventValidation.fixtures.json"
    ))
    .unwrap();

    for case in fixtures["cases"].as_array().unwrap() {
        let input: EventInput = serde_json::from_value(case["input"].clone()).unwrap();

        match validate_event(input) {
            Ok(output) => assert_eq!(
                serde_json::to_value(output).unwrap(),
                case["output"],
                "{case}"
            ),
            Err(Error::Invalid(message)) => assert_eq!(case["error"], message, "{case}"),
            Err(error) => panic!("{error:?}"),
        }
    }

    for limit in fixtures["limits"].as_array().unwrap() {
        let text = limit["character"]
            .as_str()
            .unwrap()
            .repeat(limit["count"].as_u64().unwrap() as usize);
        let mut input = timed("Meeting");
        match limit["field"].as_str().unwrap() {
            "title" => input.title = text,
            "location" => input.location = Some(text),
            _ => input.description = Some(text),
        }

        assert_eq!(validate_event(input).is_ok(), limit["valid"], "{limit}");
    }
}

#[test]
#[ignore = "benchmark"]
fn benchmark() {
    for size in [100, 1_000, 10_000] {
        let temp = TempDatabase::new();
        temp.open().with(list).unwrap();
        let mut raw = temp.raw();
        let transaction = raw.transaction().unwrap();
        for _ in 0..size {
            transaction
                .execute(
                    "INSERT INTO events (id, title, all_day, starts_at, ends_at, description,
                     created_at, updated_at) VALUES (?1, 'Meeting', 0,
                     '2026-12-17T09:00:00.000Z', '2026-12-17T10:00:00.000Z', ?2, 'now', 'now')",
                    [Uuid::new_v4().to_string(), "x".repeat(200)],
                )
                .unwrap();
        }
        transaction.commit().unwrap();
        drop(raw);

        let database = temp.open();
        let started = Instant::now();
        database.with(|_| Ok(())).unwrap();
        let opening = started.elapsed();
        let started = Instant::now();
        assert_eq!(database.with(list).unwrap().len(), size);
        let listing = started.elapsed();
        let started = Instant::now();
        let event = database.with(|c| create(c, timed("New"))).unwrap();
        let creating = started.elapsed();
        let started = Instant::now();
        database
            .with(|c| update(c, &event.id, timed("Edit")))
            .unwrap();
        let updating = started.elapsed();
        let started = Instant::now();
        database.with(|c| delete(c, &event.id)).unwrap();
        println!(
            "{size}: open {opening:?}, list {listing:?}, create {creating:?}, update {updating:?}, delete {:?}",
            started.elapsed()
        );
    }
}

#[test]
fn local_events_move_between_local_calendars_but_not_to_provider_calendars() {
    let temp = TempDatabase::new();
    let database = temp.open();
    let target = database
        .with(|connection| {
            crate::calendars::repository::create_local(
                connection,
                crate::calendars::model::NewLocalCalendar {
                    name: "Side".to_owned(),
                    color: "#336699".to_owned(),
                },
            )
        })
        .unwrap();
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, "move", "move@example.com", None)
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: "work".to_owned(),
                    name: "Work".to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let remote = database
        .with(crate::calendars::repository::list)
        .unwrap()
        .into_iter()
        .find(|calendar| calendar.account_id.is_some())
        .unwrap();
    let event = database
        .with(|connection| create(connection, timed("Movable")))
        .unwrap();
    let moved = |calendar: &str| EventInput {
        calendar_id: Some(calendar.to_owned()),
        ..timed("Movable")
    };

    database
        .with(|connection| update(connection, &event.id, moved(&remote.id)))
        .unwrap_err();
    let saved = database
        .with(|connection| update(connection, &event.id, moved(&target.id)))
        .unwrap();

    assert_eq!(saved.calendar_id, target.id);
    assert_eq!(saved.id, event.id);
    assert_eq!(database.with(list).unwrap().len(), 1);
    database
        .with(|connection| update(connection, &event.id, moved(&remote.id)))
        .unwrap_err();
}
