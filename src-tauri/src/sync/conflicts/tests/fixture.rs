use super::super::*;
use crate::events::model::EventInput;
use crate::sync::repository::{self, RemoteEvent, SyncTarget};
use std::{path::PathBuf, sync::Arc};
use uuid::Uuid;

pub(super) struct Fixture {
    path: PathBuf,
    pub(super) database: Arc<crate::database::Database>,
    pub(super) calendar_id: String,
    pub(super) event_id: String,
    pub(super) revision: String,
    pub(super) remote: RemoteEvent,
}

impl Fixture {
    pub(super) fn new(access: crate::calendars::model::AccessLevel) -> Self {
        let path = std::env::temp_dir().join(format!("dayctl-conflict-{}", Uuid::new_v4()));
        let database = Arc::new(crate::database::Database::new(path.join("db.sqlite3")));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    "subject",
                    "test@example.com",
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
                        provider_calendar_id: "provider-calendar".to_owned(),
                        name: "Work".to_owned(),
                        access_level: access,
                        color: None,
                    }],
                )
            })
            .unwrap();
        let calendar_id: String = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT id FROM calendars WHERE account_id = ?1",
                        [&account.id],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        let event = database
            .with(|connection| {
                crate::events::repository::create(
                    connection,
                    EventInput {
                        calendar_id: Some(calendar_id.clone()),
                        title: "Local version".to_owned(),
                        all_day: true,
                        starts_at: "2026-12-07".to_owned(),
                        ends_at: "2026-12-08".to_owned(),
                        location: None,
                        description: None,
                    },
                )
            })
            .unwrap();
        let remote_content = EventInput {
            calendar_id: Some(calendar_id.clone()),
            title: "Google version".to_owned(),
            all_day: true,
            starts_at: "2026-12-08".to_owned(),
            ends_at: "2026-12-09".to_owned(),
            location: None,
            description: None,
        };
        let payload = serde_json::json!({"id":"remote-event","etag":"etag-2","status":"confirmed",
                "summary":"Google version","start":{"date":"2026-12-08"},"end":{"date":"2026-12-09"}}).to_string();
        let remote = RemoteEvent {
            provider_event_id: "remote-event".to_owned(),
            etag: Some("etag-2".to_owned()),
            payload,
            recurrence: None,
            content: Some(remote_content),
            deleted: false,
            created_at: None,
            updated_at: None,
        };
        database
            .with(|connection| {
                let transaction = connection.transaction()?;
                let target = SyncTarget {
                    account_id: account.id.clone(),
                    calendar_id: calendar_id.clone(),
                    provider_calendar_id: "provider-calendar".to_owned(),
                    provider: crate::providers::ProviderId::Google,
                    access_level: "writer".to_owned(),
                    sync_token: None,
                    generation: 0,
                    retry_after: None,
                };
                repository::record_conflict(
                    &transaction,
                    &target,
                    &event.id,
                    Some(&remote),
                    &remote.etag,
                )?;
                transaction.commit()?;
                Ok(())
            })
            .unwrap();
        let (_, revision): (String, String) = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT id, revision FROM sync_conflicts WHERE event_id = ?1",
                        [&event.id],
                        |row| Ok((row.get(0)?, row.get(1)?)),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        Self {
            path,
            database,
            calendar_id,
            event_id: event.id,
            revision,
            remote,
        }
    }

    pub(super) fn record(&self) -> ConflictRecord {
        self.database
            .with(|connection| {
                let id: String = connection.query_row(
                    "SELECT id FROM sync_conflicts WHERE event_id = ?1",
                    [&self.event_id],
                    |row| row.get(0),
                )?;
                query_record(connection, &id)?.ok_or(crate::database::Error::NotFound)
            })
            .unwrap()
    }

    pub(super) fn conflict_id(&self) -> String {
        self.database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT id FROM sync_conflicts WHERE event_id = ?1",
                        [&self.event_id],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}
