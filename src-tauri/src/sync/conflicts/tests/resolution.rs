mod refusals;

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
