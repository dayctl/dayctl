use super::fake_provider::*;
use super::fixtures::*;
use super::*;

#[test]
fn shared_engine_syncs_through_a_non_google_provider_resolved_by_account_authority() {
    let temp = TempDatabase::new();
    let database = Arc::new(crate::database::Database::new(temp.path()));
    let (account_id, calendar_id) = add_caldav_calendar(&database, "https://dav.example");
    let resolver = Arc::new(FakeResolver {
        provider: FakeProvider,
    });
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
        Some(super::UNAVAILABLE_BUILD)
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
        Arc::new(FakeResolver {
            provider: FakeProvider,
        }),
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
