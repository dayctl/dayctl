use super::*;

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
    assert_eq!(record.provider, crate::providers::ProviderId::Google);
    assert_eq!(
        record.provider_event_id.as_deref(),
        Some(remote.provider_event_id.as_str())
    );
    assert!(super::super::recurrence::owns_created_event(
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
