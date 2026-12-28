use super::super::super::failure::StageError;
use super::super::super::repository::{self, EventChanges, SyncTarget};
use super::super::SyncEngine;
use super::super::errors::{
    is_account_wide, is_rejected_credential, lost_access, record_target_error,
};
use super::super::model::{SyncOutcome, SyncReport};
use crate::providers::{CalendarProvider, ProviderCredential};

pub(super) fn synchronize(
    engine: &SyncEngine,
    account_id: &str,
    provider: &dyn CalendarProvider,
    mut credential: ProviderCredential,
    targets: Vec<SyncTarget>,
    sqlite_committed: bool,
) -> SyncReport {
    let mut statuses = Vec::with_capacity(targets.len());
    let mut changed = false;
    let mut totals = EventChanges::default();
    let mut full_syncs = 0;
    let mut incremental_syncs = 0;
    let mut failed_calendars = 0;
    let mut failures = Vec::new();
    let mut successes = 0;
    let mut deferred = 0;
    let mut account_blocked = false;
    for target in targets {
        if repository::retry_deferred(&target) {
            deferred += 1;
            engine.collect_status(&target, &mut statuses, &mut failures);
            continue;
        }
        if target.sync_token.is_some() {
            incremental_syncs += 1;
        } else {
            full_syncs += 1;
        }
        let mut outbox_changes = EventChanges::default();
        let outbox_result =
            engine.process_outbox(provider, &mut credential, &target, &mut outbox_changes);
        changed |= outbox_changes.inserted + outbox_changes.updated + outbox_changes.deleted > 0;
        totals.add(outbox_changes);
        if let Err(error) = &outbox_result {
            failed_calendars += 1;
            failures.push(StageError::failure_of("process outbox", error));
            if lost_access(error) {
                engine.expire_metadata(account_id);
            }
            record_target_error(&engine.database, &target, "push_changes", error);
            if is_rejected_credential(error) {
                let _ = engine.database.with(|connection| {
                    crate::accounts::repository::update_status(connection, account_id, "revoked")
                });
            }
            account_blocked = is_account_wide(error);
        }
        if account_blocked {
            engine.collect_status(&target, &mut statuses, &mut failures);
            break;
        }
        let mut calendar_changes = EventChanges::default();
        let result = engine
            .sync_calendar(provider, &mut credential, &target, &mut calendar_changes)
            .and_then(|()| {
                engine.send_responses(provider, &mut credential, &target, &mut calendar_changes)
            });
        changed |=
            calendar_changes.inserted + calendar_changes.updated + calendar_changes.deleted > 0;
        totals.add(calendar_changes);
        match result {
            Ok(()) => {
                successes += 1;
                let _ = engine.database.with(|connection| {
                    crate::accounts::repository::update_status(connection, account_id, "connected")
                });
            }
            Err(error) => {
                failed_calendars += 1;
                failures.push(StageError::failure_of("synchronize calendar", &error));
                if lost_access(&error) {
                    engine.expire_metadata(account_id);
                }
                record_target_error(&engine.database, &target, "pull_events", &error);
                if is_rejected_credential(&error) {
                    let _ = engine.database.with(|connection| {
                        crate::accounts::repository::update_status(
                            connection, account_id, "revoked",
                        )
                    });
                }
                account_blocked = is_account_wide(&error);
            }
        }
        engine.collect_status(&target, &mut statuses, &mut failures);
        if account_blocked {
            break;
        }
    }
    let outcome = if failed_calendars == 0 && deferred == 0 {
        SyncOutcome::Successful
    } else if successes > 0 {
        SyncOutcome::PartiallySuccessful
    } else if deferred > 0 {
        SyncOutcome::Deferred
    } else {
        SyncOutcome::Failed
    };
    SyncReport {
        outcome,
        accounts_processed: 1,
        statuses,
        changed,
        sqlite_committed,
        inserted: totals.inserted,
        updated: totals.updated,
        deleted: totals.deleted,
        full_syncs,
        incremental_syncs,
        successful_calendars: successes,
        deferred_calendars: deferred,
        failures,
    }
}
