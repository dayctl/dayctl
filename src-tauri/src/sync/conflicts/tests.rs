use std::{path::PathBuf, sync::Arc};

use crate::database::Error;
use crate::events::model::EventInput;
use crate::providers::{DecodedMutation, NewRecurrence, StoredMutation, StoredMutationV1};
use crate::sync::repository::{self, RemoteEvent, SyncTarget};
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

fn queue_recurring_conflict(fixture: &Fixture, operation: &str, owned: bool) -> RemoteEvent {
    let record = fixture.record();
    let provider_event_id = Uuid::parse_str(&fixture.event_id)
        .unwrap()
        .simple()
        .to_string();
    let marker = if owned {
        provider_event_id.as_str()
    } else {
        "another-event"
    };
    let payload = serde_json::json!({
        "id": provider_event_id,
        "etag": "etag-recurrence",
        "status": "confirmed",
        "summary": "Google version",
        "start": {"date": "2026-12-08"},
        "end": {"date": "2026-12-09"},
        "recurrence": ["RRULE:FREQ=WEEKLY"],
        "extendedProperties": {"private": {"dayctlCreate": marker}}
    })
    .to_string();
    let mutation = StoredMutation::encode(StoredMutationV1::Upsert {
        event: EventInput {
            calendar_id: Some(fixture.calendar_id.clone()),
            title: "Local version".to_owned(),
            all_day: true,
            starts_at: "2026-12-07".to_owned(),
            ends_at: "2026-12-08".to_owned(),
            location: None,
            description: None,
        },
        changed: None,
        recurrence: Some(NewRecurrence {
            rules: vec!["RRULE:FREQ=WEEKLY".to_owned()],
            time_zone: "Europe/Prague".to_owned(),
        }),
        series: None,
    })
    .unwrap();
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_outbox SET operation = ?2, mutation = ?3, status = 'conflict' WHERE id = ?1",
                rusqlite::params![record.outbox_id, operation, mutation],
            )?;
            connection.execute(
                "UPDATE sync_conflicts SET remote_value = ?2, remote_etag = 'etag-recurrence' WHERE id = ?1",
                rusqlite::params![record.id, payload],
            )?;
            connection.execute(
                "INSERT INTO external_event_links (id, event_id, account_id, calendar_id, provider_event_id, etag, provider_payload)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'etag-recurrence', ?6)
                 ON CONFLICT(event_id) DO UPDATE SET provider_event_id = excluded.provider_event_id,
                 etag = excluded.etag, provider_payload = excluded.provider_payload",
                rusqlite::params![Uuid::new_v4().to_string(), fixture.event_id, record.account_id,
                    fixture.calendar_id, provider_event_id, payload],
            )?;
            Ok(())
        })
        .unwrap();
    RemoteEvent {
        provider_event_id,
        etag: Some("etag-recurrence".to_owned()),
        payload,
        recurrence: Some("RRULE:FREQ=WEEKLY".to_owned()),
        content: Some(EventInput {
            calendar_id: Some(fixture.calendar_id.clone()),
            title: "Google version".to_owned(),
            all_day: true,
            starts_at: "2026-12-08".to_owned(),
            ends_at: "2026-12-09".to_owned(),
            location: None,
            description: None,
        }),
        deleted: false,
        created_at: None,
        updated_at: None,
    }
}

#[test]
fn ambiguous_recurring_create_requires_owned_remote_with_etag() {
    for (owned, etag) in [(false, Some("etag-recurrence")), (true, None)] {
        let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
        let mut remote = queue_recurring_conflict(&fixture, "create", owned);
        remote.etag = etag.map(str::to_owned);
        let record = fixture.record();
        assert!(matches!(
            fixture.database.with(|connection| apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::KeepLocal,
                Some(&remote),
            )),
            Err(Error::Invalid(_))
        ));
        assert!(matches!(
            fixture.database.with(|connection| apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::KeepBoth,
                Some(&remote),
            )),
            Err(Error::Invalid(_))
        ));
    }
}

#[test]
fn owned_recurring_create_keeps_rules_and_imported_series_updates_need_no_marker() {
    let created = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let remote = queue_recurring_conflict(&created, "create", true);
    created
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE events SET title='Latest local content' WHERE id=?1",
                [&created.event_id],
            )?;
            Ok(())
        })
        .unwrap();
    let record = created.record();
    assert_eq!(record.provider, "google");
    assert_eq!(
        record.provider_event_id.as_deref(),
        Some(remote.provider_event_id.as_str())
    );
    assert!(super::recurrence::owns_created_event(
        &record,
        &remote.payload
    ));
    created
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::KeepLocal,
                Some(&remote),
            )
        })
        .unwrap();
    created
        .database
        .with(|connection| {
            let raw: String = connection.query_row(
                "SELECT mutation FROM sync_outbox WHERE event_id = ?1 ORDER BY created_at DESC LIMIT 1",
                [&created.event_id],
                |row| row.get(0),
            )?;
            let DecodedMutation::Versioned(mutation) = StoredMutation::decode(&raw).unwrap() else {
                panic!("the queued mutation was not versioned");
            };
            let StoredMutationV1::Upsert { event, recurrence: Some(recurrence), .. } = *mutation else {
                panic!("recurrence was not preserved");
            };
            assert_eq!(event.title, "Latest local content");
            assert_eq!(recurrence.rules, ["RRULE:FREQ=WEEKLY"]);
            assert_eq!(recurrence.time_zone, "Europe/Prague");
            Ok(())
        })
        .unwrap();

    let imported = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let remote = queue_recurring_conflict(&imported, "update", false);
    let record = imported.record();
    imported
        .database
        .with(|connection| {
            apply(
                connection,
                &record,
                &record.revision,
                ConflictResolution::KeepLocal,
                Some(&remote),
            )
        })
        .unwrap();
}

#[test]
fn ambiguous_ordinary_create_cannot_overwrite_unowned_remote_event() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let remote = queue_recurring_conflict(&fixture, "create", false);
    let record = fixture.record();
    let ordinary = StoredMutation::encode(StoredMutationV1::Upsert {
        event: EventInput {
            calendar_id: Some(fixture.calendar_id.clone()),
            title: "Local version".to_owned(),
            all_day: true,
            starts_at: "2026-12-07".to_owned(),
            ends_at: "2026-12-08".to_owned(),
            location: None,
            description: None,
        },
        changed: None,
        recurrence: None,
        series: None,
    })
    .unwrap();
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_outbox SET mutation = ?2 WHERE id = ?1",
                rusqlite::params![record.outbox_id, ordinary],
            )?;
            Ok(())
        })
        .unwrap();

    assert!(matches!(
        fixture.database.with(|connection| apply(
            connection,
            &record,
            &record.revision,
            ConflictResolution::KeepLocal,
            Some(&remote),
        )),
        Err(Error::Invalid(_))
    ));
    assert!(
        fixture
            .database
            .with(|connection| {
                let status: String = connection.query_row(
                    "SELECT resolution_status FROM sync_conflicts WHERE id = ?1",
                    [&record.id],
                    |row| row.get(0),
                )?;
                Ok(status)
            })
            .unwrap()
            == "open"
    );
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
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_outbox SET operation='update' WHERE event_id=?1",
                [&fixture.event_id],
            )?;
            Ok(())
        })
        .unwrap();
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
fn remote_deletion_does_not_turn_an_update_into_a_create() {
    let restore = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let conflict_id = restore.conflict_id();
    restore
        .database
        .with(|connection| {
            let transaction = connection.transaction()?;
            transaction.execute(
                "UPDATE sync_outbox SET operation='update' WHERE event_id=?1",
                [&restore.event_id],
            )?;
            transaction.execute(
                "UPDATE sync_conflicts SET remote_value=NULL, remote_etag=NULL WHERE id=?1",
                [&conflict_id],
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
    assert!(matches!(
        restore.database.with(|connection| apply(
            connection,
            &deleted_remote,
            &restore.revision,
            ConflictResolution::KeepLocal,
            None,
        )),
        Err(Error::Invalid(_))
    ));
    restore
        .database
        .with(|connection| {
            let operation: String = connection.query_row(
                "SELECT operation FROM sync_outbox WHERE event_id=?1",
                [&restore.event_id],
                |row| row.get(0),
            )?;
            assert_eq!(operation, "update");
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
    fixture
        .database
        .with(|connection| {
            connection.execute(
                "UPDATE sync_outbox SET operation='update' WHERE event_id=?1",
                [&fixture.event_id],
            )?;
            Ok(())
        })
        .unwrap();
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

#[test]
fn a_revoked_account_keeps_conflicts_inspectable_but_not_resolvable() {
    let fixture = Fixture::new(crate::calendars::model::AccessLevel::Writer);
    let id = fixture.conflict_id();
    let adapter = crate::providers::google::GoogleProvider::with_api(
        crate::providers::google::GoogleApi::new().unwrap(),
        None,
    );
    let providers = crate::providers::google::GoogleProviderResolver::with_provider(adapter);
    let inspect = |status: &str| {
        fixture
            .database
            .with(|connection| {
                connection.execute("UPDATE accounts SET status = ?1", [status])?;
                get(connection, &id, &providers)
            })
            .unwrap()
    };

    let before = inspect("connected");
    let revoked = inspect("revoked");
    assert_eq!(revoked.local.as_ref().unwrap().title, "Local version");
    assert_eq!(revoked.remote.as_ref().unwrap().title, "Google version");
    assert!(!revoked.can_keep_local);
    assert!(!revoked.can_use_remote);
    assert!(!revoked.can_keep_both);
    let account_id = fixture.record().account_id;
    assert!(
        fixture
            .database
            .with(|connection| repository::account_identity(connection, &account_id))
            .is_err()
    );

    let reconnected = inspect("connected");
    assert_eq!(reconnected.can_keep_local, before.can_keep_local);
    assert_eq!(reconnected.can_keep_both, before.can_keep_both);
    assert!(reconnected.can_keep_both);
    assert!(reconnected.can_use_remote);
}
