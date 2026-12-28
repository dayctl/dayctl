use super::*;
use crate::database::{Error, Result};
use crate::sync::engine::remote::provider_event_to_remote;
use crate::sync::repository::RemoteEvent;

pub(super) struct TempDatabase(PathBuf);

impl TempDatabase {
    pub(super) fn new() -> Self {
        Self(std::env::temp_dir().join(format!("dayctl-sync-{}", Uuid::new_v4())))
    }

    pub(super) fn path(&self) -> PathBuf {
        self.0.join("calendar.sqlite3")
    }
}

impl Drop for TempDatabase {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
pub(super) fn add_caldav_calendar(
    database: &crate::database::Database,
    authority: &str,
) -> (String, String) {
    add_calendar(database, ProviderId::Caldav, authority)
}

pub(super) fn add_calendar(
    database: &crate::database::Database,
    provider: ProviderId,
    authority: &str,
) -> (String, String) {
    database.with(|connection| {
            let account_id = Uuid::new_v4().to_string();
            let calendar_id = Uuid::new_v4().to_string();
            connection.execute("INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at) VALUES (?1, ?3, ?2, 'user-1', 'user@example.test', 'connected', 'now', 'now')", rusqlite::params![account_id, authority, provider.as_str()])?;
            connection.execute("INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, is_default, visible, sync_enabled, created_at, updated_at) VALUES (?1, ?2, 'remote-calendar', ?3, 'Remote', '#123456', 'writer', 0, 1, 1, 'now', 'now')", rusqlite::params![calendar_id, account_id, provider.as_str()])?;
            Ok((account_id, calendar_id))
        }).unwrap()
}
pub(super) fn add_google_calendar(
    database: &crate::database::Database,
    subject: &str,
    email: &str,
    provider_calendar_id: &str,
) -> (String, String) {
    let account = database
        .with(|connection| {
            crate::accounts::repository::upsert_google(connection, subject, email, None)
        })
        .unwrap();
    database
        .with(|connection| {
            crate::calendars::repository::sync_external(
                connection,
                &account.id,
                vec![crate::calendars::model::ExternalCalendar {
                    rename_scope: None,
                    provider_calendar_id: provider_calendar_id.to_owned(),
                    name: provider_calendar_id.to_owned(),
                    access_level: crate::calendars::model::AccessLevel::Writer,
                    color: None,
                }],
            )
        })
        .unwrap();
    let calendar_id = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT id FROM calendars WHERE account_id = ?1",
                    [&account.id],
                    |row| row.get::<_, String>(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    (account.id, calendar_id)
}

pub(super) fn stable_google_event_id(local_id: &str) -> Result<String> {
    uuid::Uuid::parse_str(local_id)
        .map(|id| id.simple().to_string())
        .map_err(|_| Error::Invalid("Invalid local event identifier."))
}

pub(super) fn map_event(
    event: crate::providers::google::GoogleEvent,
    free_busy: bool,
) -> std::result::Result<RemoteEvent, ()> {
    crate::providers::google::map_google_event(event, free_busy)
        .map(|event| provider_event_to_remote(&event))
        .map_err(|_| ())
}

pub(super) fn map_range(
    start: &crate::providers::google::GoogleEventDateTime,
    end: &crate::providers::google::GoogleEventDateTime,
) -> Option<(bool, String, String)> {
    match (&start.date, &end.date, &start.date_time, &end.date_time) {
        (Some(start), Some(end), None, None) => Some((true, start.clone(), end.clone())),
        (None, None, Some(start), Some(end)) => {
            let normalize = |value: &str| {
                time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc3339)
                    .ok()
                    .map(|value| {
                        crate::events::validation::format_timestamp(
                            value.to_offset(time::UtcOffset::UTC),
                        )
                    })
            };
            Some((false, normalize(start)?, normalize(end)?))
        }
        _ => None,
    }
}
