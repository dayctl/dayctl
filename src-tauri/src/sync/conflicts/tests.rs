use std::{path::PathBuf, sync::Arc};

use rusqlite::params;
use uuid::Uuid;

use super::*;

#[test]
fn remote_resolution_uses_neutral_name_and_accepts_legacy_ipc_value() {
    assert!(matches!(
        serde_json::from_str::<ConflictResolution>("\"useGoogle\"").unwrap(),
        ConflictResolution::UseRemote
    ));
    assert_eq!(
        serde_json::to_string(&ConflictResolution::UseRemote).unwrap(),
        "\"useRemote\""
    );
}

struct Fixture {
    path: PathBuf,
    database: Arc<crate::database::Database>,
    calendar_id: String,
    event_id: String,
    revision: String,
    remote: RemoteEvent,
}

impl Fixture {
    fn new(access: crate::calendars::model::AccessLevel) -> Self {
        let path = std::env::temp_dir().join(format!("yellowey-conflict-{}", Uuid::new_v4()));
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
                crate::calendars::repository::sync_google(
                    connection,
                    &account.id,
                    vec![crate::calendars::model::ExternalCalendar {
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
                    provider: "google".to_owned(),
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

    fn record(&self) -> ConflictRecord {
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

    fn conflict_id(&self) -> String {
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

#[test]
fn inspection_returns_typed_versions_without_provider_payloads() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let id = fixture.conflict_id();
    let adapter = crate::providers::google::GoogleProvider::with_api(
        crate::providers::google::GoogleApi::new().unwrap(),
        None,
    );
    let providers = crate::providers::google::GoogleProviderResolver::with_provider(adapter);
    let conflict = fixture
        .database
        .with(|connection| get(connection, &id, &providers))
        .unwrap();
    assert_eq!(conflict.local.as_ref().unwrap().title, "Local version");
    assert_eq!(conflict.remote.as_ref().unwrap().title, "Google version");
    assert!(conflict.can_keep_both);
    assert!(!serde_json::to_string(&conflict).unwrap().contains("etag-2"));
}

#[test]
fn keep_local_queues_conditional_update_with_current_etag() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = fixture.record();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &fixture.revision,
                ConflictResolution::KeepLocal,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture.database.with(|connection| {
            let (operation, etag, state): (String, Option<String>, String) = connection.query_row(
                "SELECT o.operation, o.base_etag, f.resolution_status FROM sync_outbox o JOIN sync_conflicts f ON f.event_id=o.event_id WHERE o.event_id=?1",
                [&fixture.event_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )?;
            assert_eq!(operation, "update");
            assert_eq!(etag.as_deref(), Some("etag-2"));
            assert_eq!(state, "queued");
            Ok(())
        }).unwrap();
}

#[test]
fn use_google_applies_remote_and_clears_superseded_work_atomically() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = fixture.record();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &fixture.revision,
                ConflictResolution::UseRemote,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture
        .database
        .with(|connection| {
            let title: String = connection.query_row(
                "SELECT title FROM events WHERE id=?1",
                [&fixture.event_id],
                |row| row.get(0),
            )?;
            let pending: u32 = connection.query_row(
                "SELECT count(*) FROM sync_outbox WHERE event_id=?1",
                [&fixture.event_id],
                |row| row.get(0),
            )?;
            let conflicts: u32 = connection.query_row(
                "SELECT count(*) FROM sync_conflicts WHERE event_id=?1",
                [&fixture.event_id],
                |row| row.get(0),
            )?;
            assert_eq!(title, "Google version");
            assert_eq!(pending, 0);
            assert_eq!(conflicts, 0);
            Ok(())
        })
        .unwrap();
    assert!(matches!(
        fixture.database.with(|connection| apply(
            connection,
            &record,
            &fixture.revision,
            ConflictResolution::KeepLocal,
            Some(&fixture.remote),
        )),
        Err(Error::NotFound)
    ));
}

#[test]
fn stale_revisions_and_read_only_writes_are_rejected_without_mutation() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET access_level='reader' WHERE id=?1",
                [&fixture.calendar_id],
            )?;
            Ok(())
        })
        .unwrap();
    let record = fixture.record();
    assert!(matches!(
        fixture.database.with(|connection| apply(
            connection,
            &record,
            "stale",
            ConflictResolution::UseRemote,
            Some(&fixture.remote)
        )),
        Err(Error::Conflict)
    ));
    assert!(matches!(
        fixture.database.with(|connection| apply(
            connection,
            &record,
            &fixture.revision,
            ConflictResolution::KeepLocal,
            Some(&fixture.remote)
        )),
        Err(Error::Invalid(_))
    ));
}

#[test]
fn keep_both_creates_distinct_local_identity_and_durable_outbox_resolution() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = fixture.record();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &fixture.revision,
                ConflictResolution::KeepBoth,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture
        .database
        .with(|connection| {
            let count: u32 = connection.query_row(
                "SELECT count(*) FROM events WHERE calendar_id=?1 AND deleted_at IS NULL",
                [&fixture.calendar_id],
                |row| row.get(0),
            )?;
            let (copy, status): (String, String) = connection.query_row(
                "SELECT resolution_event_id, resolution_status FROM sync_conflicts WHERE id=?1",
                [&record.id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            assert_eq!(count, 2);
            assert_ne!(copy, fixture.event_id);
            assert_eq!(status, "queued");
            let copied_link: u32 = connection.query_row(
                "SELECT count(*) FROM external_event_links WHERE event_id=?1",
                [&copy],
                |row| row.get(0),
            )?;
            assert_eq!(copied_link, 0);
            Ok(())
        })
        .unwrap();
}

#[test]
fn local_update_against_remote_deletion_can_restore_or_accept_deletion() {
    let restore = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let deleted_remote = restore.record();
    restore
        .database
        .with(|connection| {
            let transaction = connection.transaction()?;
            transaction.execute(
                "UPDATE sync_conflicts SET remote_value=NULL, remote_etag=NULL WHERE id=?1",
                [&deleted_remote.id],
            )?;
            transaction.commit()?;
            Ok(())
        })
        .unwrap();

    let accept = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = accept.record();
    accept
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_conflicts SET remote_value=NULL, remote_etag=NULL WHERE id=?1",
                [&record.id],
            )?;
            Ok(())
        })
        .unwrap();
    let record = accept.record();
    accept
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::UseRemote,
                None,
            )
        })
        .unwrap();
    accept
        .database
        .with(|connection| {
            let deleted: Option<String> = connection.query_row(
                "SELECT deleted_at FROM events WHERE id=?1",
                [&accept.event_id],
                |row| row.get(0),
            )?;
            assert!(deleted.is_some());
            Ok(())
        })
        .unwrap();
    let deleted_remote = restore.record();
    restore
        .database
        .with(|connection| {
            apply(
                connection,
                &deleted_remote,
                &restore.revision,
                ConflictResolution::KeepLocal,
                None,
            )
        })
        .unwrap();
    restore
        .database
        .with(|connection| {
            let operation: String = connection.query_row(
                "SELECT operation FROM sync_outbox WHERE event_id=?1",
                [&restore.event_id],
                |row| row.get(0),
            )?;
            assert_eq!(operation, "create");
            Ok(())
        })
        .unwrap();

    let accept = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let original = accept.record();
    accept.database.with(|connection| {
            let transaction = connection.transaction()?;
            transaction.execute("UPDATE events SET deleted_at='2026-12-07T00:00:00Z' WHERE id=?1", [&accept.event_id])?;
            transaction.execute("UPDATE sync_conflicts SET local_value=json_set(local_value, '$.deleted', json('true')) WHERE id=?1", [&original.id])?;
            transaction.execute("UPDATE sync_conflicts SET updated_at='2026-12-07T00:00:01Z' WHERE id=?1", [&original.id])?;
            transaction.commit()?;
            Ok(())
        }).unwrap();
    let record = accept.record();
    accept
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::UseRemote,
                Some(&accept.remote),
            )
        })
        .unwrap();
    accept
        .database
        .with(|connection| {
            let (title, deleted): (String, Option<String>) = connection.query_row(
                "SELECT title, deleted_at FROM events WHERE id=?1",
                [&accept.event_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            assert_eq!(title, "Google version");
            assert!(deleted.is_none());
            Ok(())
        })
        .unwrap();
}

#[test]
fn failed_resolution_retry_reuses_existing_outbox_identity() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = fixture.record();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &fixture.revision,
                ConflictResolution::KeepBoth,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture.database.with(|connection| {
            connection.execute("UPDATE sync_outbox SET status='failed' WHERE event_id=(SELECT resolution_event_id FROM sync_conflicts WHERE id=?1)", [&record.id])?;
            connection.execute("UPDATE sync_conflicts SET resolution_status='failed' WHERE id=?1", [&record.id])?;
            Ok(())
        }).unwrap();
    let failed = fixture.record();
    let copy_id: String = fixture
        .database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT resolution_event_id FROM sync_conflicts WHERE id=?1",
                    [&record.id],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &failed,
                &failed.revision,
                ConflictResolution::Retry,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture.database.with(|connection| {
            let (status, count): (String, u32) = connection.query_row("SELECT (SELECT status FROM sync_outbox WHERE event_id=?1), (SELECT count(*) FROM events WHERE calendar_id=?2 AND deleted_at IS NULL)", params![copy_id, fixture.calendar_id], |row| Ok((row.get(0)?, row.get(1)?)))?;
            assert_eq!(status, "pending");
            assert_eq!(count, 2);
            Ok(())
        }).unwrap();
}

#[test]
fn local_deletion_against_remote_update_queues_conditional_delete() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let original = fixture.record();
    fixture.database.with(|connection| {
            connection.execute("UPDATE events SET deleted_at='2026-12-07T00:00:00Z' WHERE id=?1", [&fixture.event_id])?;
            connection.execute("UPDATE sync_conflicts SET local_value=json_set(local_value, '$.deleted', json('true')) WHERE id=?1", [&original.id])?;
            Ok(())
        }).unwrap();
    let record = fixture.record();
    fixture
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::KeepLocal,
                Some(&fixture.remote),
            )
        })
        .unwrap();
    fixture
        .database
        .with(|connection| {
            let (operation, etag): (String, Option<String>) = connection.query_row(
                "SELECT operation, base_etag FROM sync_outbox WHERE event_id=?1",
                [&fixture.event_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            assert_eq!(operation, "delete");
            assert_eq!(etag.as_deref(), Some("etag-2"));
            Ok(())
        })
        .unwrap();
}

#[test]
fn provider_write_failure_rolls_back_event_outbox_and_conflict_state() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let record = fixture.record();
    fixture.database.with(|connection| {
            connection.execute_batch("CREATE TRIGGER reject_link BEFORE INSERT ON external_event_links BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;")?;
            Ok(())
        }).unwrap();
    assert!(
        fixture
            .database
            .with(|connection| apply(
                connection,
                &record,
                &fixture.revision,
                ConflictResolution::UseRemote,
                Some(&fixture.remote)
            ))
            .is_err()
    );
    fixture
        .database
        .with(|connection| {
            let title: String = connection.query_row(
                "SELECT title FROM events WHERE id=?1",
                [&fixture.event_id],
                |row| row.get(0),
            )?;
            let conflict_count: u32 = connection.query_row(
                "SELECT count(*) FROM sync_conflicts WHERE id=?1",
                [&record.id],
                |row| row.get(0),
            )?;
            let outbox_count: u32 = connection.query_row(
                "SELECT count(*) FROM sync_outbox WHERE event_id=?1",
                [&fixture.event_id],
                |row| row.get(0),
            )?;
            assert_eq!(title, "Local version");
            assert_eq!(conflict_count, 1);
            assert_eq!(outbox_count, 1);
            Ok(())
        })
        .unwrap();
}
