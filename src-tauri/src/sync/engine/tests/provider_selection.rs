use super::fake_provider::*;
use super::fixtures::*;
use super::*;

#[test]
fn shared_engine_syncs_through_a_non_google_provider_resolved_by_account_authority() {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    let resolver = Arc::new(FakeResolver::new(ProviderId::Caldav));
    let engine = SyncEngine::with_resolver(database.clone(), resolver);
    let report = engine.sync_account(&account_id).unwrap();
    assert_eq!(report.outcome, super::SyncOutcome::Successful);
    assert_eq!(report.inserted, 1);
    let title: String = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT title FROM events WHERE calendar_id = ?1",
                    [&calendar_id],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(title, "Fake provider event");
}
#[test]
fn a_build_without_google_sign_in_reports_why_changes_are_not_sent() {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, _) = add_google_calendar(&database, "s", "p@example.com", "work");
    let engine = SyncEngine::with_resolver(
        database.clone(),
        Arc::new(
            crate::providers::google::GoogleProviderResolver::with_provider(
                crate::providers::google::GoogleProvider::unconfigured(),
            ),
        ),
    );

    assert!(engine.sync_account(&account_id).is_err());

    let account = database
        .with(crate::accounts::repository::list)
        .unwrap()
        .remove(0);
    assert_eq!(
        account.sync_error.as_deref(),
        Some(
            "Google Calendar is not configured in this build. Changes are not being synchronized."
        )
    );
    assert_eq!(account.last_synced_at, None);
}
#[test]
fn unsupported_provider_authority_is_rejected_before_sync_state_or_authentication() {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://other.example");
    let engine = SyncEngine::with_resolver(
        database.clone(),
        Arc::new(FakeResolver::new(ProviderId::Caldav)),
    );
    assert!(matches!(
        engine.sync_account(&account_id),
        Err(crate::database::Error::Provider(ProviderError {
            kind: ProviderErrorKind::Unavailable,
            ..
        }))
    ));
    let attempts: i64 = database
        .with(|connection| {
            connection
                .query_row(
                    "SELECT count(*) FROM calendar_sync_state WHERE calendar_id = ?1",
                    [&calendar_id],
                    |row| row.get(0),
                )
                .map_err(Into::into)
        })
        .unwrap();
    assert_eq!(attempts, 0);
}

#[test]
fn every_provider_reaches_its_own_adapter_and_outlook_needs_a_client_id() {
    let engine = SyncEngine::new(Arc::new(crate::database::Database::new(
        TempDatabase::new().path(),
    )));
    let resolve = |provider| {
        engine
            .providers
            .resolve(&ProviderAccountIdentity {
                account_id: String::new(),
                provider,
                subject: String::new(),
                authority: None,
            })
            .map(|provider| provider.id())
    };

    for provider in ProviderId::ALL {
        assert_eq!(resolve(provider).unwrap(), provider);
    }
    for info in engine.provider_info() {
        if info.provider == ProviderId::Outlook {
            assert_eq!(
                info.availability.available,
                option_env!("MICROSOFT_OAUTH_CLIENT_ID").is_some()
            );
            assert!(!info.capabilities.conditional_updates);
            assert!(!info.capabilities.conditional_deletes);
        }
        if info.provider == ProviderId::Ics {
            assert!(info.availability.available);
        }
    }
}

#[test]
fn an_account_without_an_adapter_can_be_disconnected_only_after_confirming_the_loss() {
    use crate::accounts::disconnect::{DisconnectOperation, DisconnectStage};
    use crate::accounts::repository;

    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account, calendar) = add_calendar(&database, ProviderId::Caldav, "");
    database
        .with(|connection| {
            connection.execute(
                "UPDATE calendars SET pending_name = 'New name', rename_scope = 'shared' WHERE id = ?1",
                [&calendar],
            )?;
            Ok(())
        })
        .unwrap();
    let listed = database.with(repository::list).unwrap().remove(0);
    assert_eq!((listed.pending_count, listed.pending_rename_count), (0, 1));

    let engine = SyncEngine::with_resolver(database.clone(), Arc::new(NoAdapter));
    let disconnect = |discard| {
        let operation = DisconnectOperation::new("operation".into());
        assert!(operation.stage(DisconnectStage::PreparingDisconnect));
        engine.disconnect_account(&account, &operation, discard, |_| {})
    };
    assert!(disconnect(None).is_err());
    assert!(disconnect(Some(2)).is_err());
    assert_eq!(database.with(repository::list).unwrap().len(), 1);

    assert!(!disconnect(Some(1)).unwrap().0);
    assert!(database.with(repository::list).unwrap().is_empty());
}
