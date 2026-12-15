use super::super::super::failure::StageError;
use super::super::super::repository::{self, SyncTarget};
use super::super::SyncEngine;
use super::super::errors::{provider_error, record_target_error};
use super::super::model::{SyncOutcome, SyncReport};
use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderCredential, ProviderErrorKind,
};

pub(super) enum AuthenticationResult {
    Ready(ProviderCredential),
    Failed(SyncReport),
}

pub(super) fn authenticate(
    engine: &SyncEngine,
    provider: &dyn CalendarProvider,
    identity: &ProviderAccountIdentity,
    targets: &[SyncTarget],
    account_id: &str,
    supplied_token: Option<&str>,
) -> AuthenticationResult {
    match provider.authenticate(identity, supplied_token) {
        Ok(credential) => AuthenticationResult::Ready(credential),
        Err(error) => {
            let mut saved = false;
            let mut failures = Vec::new();
            if error.kind == ProviderErrorKind::Authentication {
                match engine
                    .database
                    .with(|connection| repository::mark_reconnect_required(connection, account_id))
                {
                    Ok(()) => saved = true,
                    Err(unsaved) => failures.push(StageError::failure_of(
                        "mark account for reconnection",
                        &unsaved,
                    )),
                }
            }
            crate::providers::log_failure(
                identity.provider.as_str(),
                "authenticate",
                "account",
                account_id,
                1,
                error,
            );
            let mapped = provider_error(error);
            failures.insert(0, StageError::failure_of("authenticate", &mapped));
            let mut statuses = Vec::with_capacity(targets.len());
            for target in targets {
                saved |= record_target_error(&engine.database, target, "authenticate", &mapped);
                engine.collect_status(target, &mut statuses, &mut failures);
            }
            AuthenticationResult::Failed(SyncReport {
                outcome: SyncOutcome::Failed,
                accounts_processed: 1,
                statuses,
                changed: false,
                sqlite_committed: saved,
                inserted: 0,
                updated: 0,
                deleted: 0,
                full_syncs: 0,
                incremental_syncs: 0,
                successful_calendars: 0,
                deferred_calendars: 0,
                failures,
            })
        }
    }
}
