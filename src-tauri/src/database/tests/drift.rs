mod inspection;
use inspection::{
    assert_healthy, has_column, identities, schema_text, stored_version, trigger_names,
};

mod recovery;
mod refusals;
mod releases;

use rusqlite::{Connection, params};
use uuid::Uuid;

use super::{TempDatabase, seed_v4};
use crate::database::{Database, Error, migrations};

const DRAFT_PROVIDER_ACCOUNTS: &str =
    include_str!("fixtures/provider_accounts_without_authority.sql");

pub(crate) struct Legacy {
    pub database: TempDatabase,
    pub account_id: String,
}

pub(crate) fn legacy(version: usize) -> Legacy {
    let database = TempDatabase::new();
    std::fs::create_dir_all(database.0.clone()).unwrap();
    let mut connection = database.raw();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..5]).unwrap();
    connection
        .execute_batch(
            "ALTER TABLE calendar_sync_state ADD COLUMN last_attempt_at TEXT;
             PRAGMA user_version = 6;",
        )
        .unwrap();
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..8]).unwrap();
    let (_, account_id, calendar_id, _) = seed_v4(&mut connection);
    seed_more(&connection, &account_id, &calendar_id);
    install_draft_provider_accounts(&mut connection);
    migrations::migrate(&mut connection, &migrations::MIGRATIONS[..version]).unwrap();
    if version >= 11 {
        seed_series(&connection);
    }
    Legacy {
        database,
        account_id,
    }
}

fn seed_more(connection: &Connection, account_id: &str, first_calendar: &str) {
    for name in ["Team", "Holidays"] {
        let calendar = Uuid::new_v4().to_string();
        connection
            .execute(
                "INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color,
                 access_level, is_default, visible, sync_enabled, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 'google', ?4, '#112233', 'reader', 0, 1, 1, 'c', 'u')",
                params![calendar, account_id, format!("{name}-calendar"), name],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO calendar_sync_state (calendar_id, account_id, sync_token, last_success_at, generation)
                 VALUES (?1, ?2, ?3, '2026-12-07T00:00:00Z', 3)",
                params![calendar, account_id, format!("cursor-{name}")],
            )
            .unwrap();
    }
    for (operation, title) in [("create", "Pending create"), ("delete", "Pending delete")] {
        let id = Uuid::new_v4().to_string();
        connection
            .execute(
                "INSERT INTO events (id, calendar_id, title, all_day, starts_at, ends_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, '2026-12-08T09:00:00.000Z', '2026-12-08T10:00:00.000Z', 'c', 'u')",
                params![id, first_calendar, title],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation, status, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, '{}', 'pending', 'created', 'updated')",
                params![Uuid::new_v4().to_string(), account_id, first_calendar, id, operation],
            )
            .unwrap();
    }
    connection
        .execute(
            "UPDATE calendar_sync_state SET generation = 4 WHERE calendar_id = ?1",
            [first_calendar],
        )
        .unwrap();
}

fn install_draft_provider_accounts(connection: &mut Connection) {
    connection
        .execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")
        .unwrap();
    let transaction = connection.transaction().unwrap();
    transaction.execute_batch(DRAFT_PROVIDER_ACCOUNTS).unwrap();
    transaction.pragma_update(None, "user_version", 9).unwrap();
    transaction.commit().unwrap();
    connection
        .execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;")
        .unwrap();
}

fn seed_series(connection: &Connection) {
    let series = Uuid::new_v4().to_string();
    connection
        .execute(
            "INSERT INTO event_series (id, calendar_id, title, time_kind, starts, duration, rule,
             rdates, exdates, created_at, updated_at)
             VALUES (?1, 'local-personal', 'Preserved series', 'date', '2026-12-07', 1,
             'FREQ=DAILY;COUNT=5', '[]', '[]', 'created', 'updated')",
            [&series],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO event_exceptions (series_id, position) VALUES (?1, '20261208')",
            [&series],
        )
        .unwrap();
}
