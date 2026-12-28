use super::*;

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
