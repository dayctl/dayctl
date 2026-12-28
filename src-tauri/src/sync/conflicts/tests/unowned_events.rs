use super::*;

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
