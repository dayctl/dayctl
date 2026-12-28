use super::*;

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
