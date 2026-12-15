use std::sync::Arc;

use rusqlite::OptionalExtension;

use super::super::repository::{self, EventChanges};
use super::SyncEngine;
use super::model::{SyncOutcome, SyncReport, empty_report};
use super::provider_error;
use crate::database::{Error, Result};
use crate::providers::{ProviderError, ProviderErrorKind, SyncReason};

impl SyncEngine {
    pub fn retry_failed(&self, account_id: &str) -> Result<()> {
        self.database
            .with(|connection| repository::retry_failed(connection, account_id))
    }

    pub fn discover_calendars_with_credential(
        &self,
        account_id: &str,
        credential: &str,
    ) -> Result<Vec<crate::providers::ProviderCalendar>> {
        let identity = self
            .database
            .with(|connection| repository::account_identity(connection, account_id))?;
        let provider = self.providers.resolve(&identity).map_err(provider_error)?;
        if provider.id() != identity.provider || !provider.availability().available {
            return Err(Error::Provider(ProviderError::new(
                ProviderErrorKind::Unavailable,
                SyncReason::Unavailable,
            )));
        }
        let mut credential = provider
            .authenticate(&identity, Some(credential))
            .map_err(provider_error)?;
        provider
            .discover_calendars(&mut credential)
            .map_err(provider_error)
    }

    pub fn disconnect_account(&self, account_id: &str) -> Result<(bool, bool)> {
        let account_lock = {
            let mut locks = self
                .account_locks
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            Arc::clone(locks.entry(account_id.to_owned()).or_default())
        };
        let _guard = account_lock
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let (identity, has_calendars) = self.database.with(|connection| {
            crate::accounts::repository::prepare_disconnect(connection, account_id)
        })?;
        let provider = self.providers.resolve(&identity).map_err(provider_error)?;
        if provider.id() != identity.provider {
            return Err(Error::Provider(ProviderError::new(
                ProviderErrorKind::Unavailable,
                SyncReason::Unavailable,
            )));
        }
        let revoked = provider.disconnect(&identity).map_err(provider_error)?;
        if let Err(error) = self
            .database
            .with(|connection| crate::accounts::repository::disconnect(connection, account_id))
        {
            let _ = self.database.with(|connection| {
                crate::accounts::repository::update_status(connection, account_id, "revoked")
            });
            return Err(error);
        }
        Ok((revoked, has_calendars))
    }

    pub fn sync_calendar_id(&self, calendar_id: &str) -> Result<SyncReport> {
        let account_id: Option<String> = self.database.with(|connection| {
                connection
                    .query_row(
                        "SELECT account_id FROM calendars WHERE id = ?1 AND source IN ('google', 'caldav')",
                        [calendar_id],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(Into::into)
            })?;
        match account_id {
            Some(account_id) => self.sync_account(&account_id),
            None => Ok(empty_report(SyncOutcome::Successful)),
        }
    }

    pub fn sync_all_connected(&self) -> Result<SyncReport> {
        let account_ids = self
            .database
            .with(|connection| repository::connected_account_ids(connection))?;
        let accounts_processed = account_ids.len();
        let mut statuses = Vec::new();
        let mut changed = false;
        let mut sqlite_committed = false;
        let mut failed_accounts = 0;
        let mut failures = Vec::new();
        let mut totals = EventChanges::default();
        let mut full_syncs = 0;
        let mut incremental_syncs = 0;
        let mut successful_calendars = 0;
        let mut deferred_calendars = 0;
        for account_id in account_ids {
            match self.sync_account_staged(&account_id, None) {
                Ok(report) => {
                    changed |= report.changed;
                    sqlite_committed |= report.sqlite_committed;
                    totals.add(EventChanges {
                        inserted: report.inserted,
                        updated: report.updated,
                        deleted: report.deleted,
                    });
                    full_syncs += report.full_syncs;
                    incremental_syncs += report.incremental_syncs;
                    successful_calendars += report.successful_calendars;
                    deferred_calendars += report.deferred_calendars;
                    failed_accounts += usize::from(matches!(
                        report.outcome,
                        SyncOutcome::Failed | SyncOutcome::PartiallySuccessful
                    ));
                    statuses.extend(report.statuses);
                    failures.extend(report.failures);
                }
                Err(failure) => {
                    failed_accounts += 1;
                    failures.push(failure.failure());
                }
            }
        }
        let outcome = if failed_accounts == 0 && deferred_calendars == 0 {
            SyncOutcome::Successful
        } else if successful_calendars > 0 {
            SyncOutcome::PartiallySuccessful
        } else if deferred_calendars > 0 {
            SyncOutcome::Deferred
        } else {
            SyncOutcome::Failed
        };
        Ok(SyncReport {
            outcome,
            accounts_processed,
            statuses,
            changed,
            sqlite_committed,
            inserted: totals.inserted,
            updated: totals.updated,
            deleted: totals.deleted,
            full_syncs,
            incremental_syncs,
            successful_calendars,
            deferred_calendars,
            failures,
        })
    }
}
