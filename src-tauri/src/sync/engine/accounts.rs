use rusqlite::OptionalExtension;

use super::super::failure::StageError;
use super::super::repository::{self, EventChanges};
use super::SyncEngine;
use super::model::{SyncOutcome, SyncReport, empty_report};
use super::provider_error;
use crate::calendars::model::AccessLevel;
use crate::database::{Error, Result};
use crate::providers::{
    CalendarProvider, ProviderCalendar, ProviderCredential, ProviderError, ProviderErrorKind,
    SyncReason,
};

pub(super) fn discover(
    provider: &dyn CalendarProvider,
    credential: &mut ProviderCredential,
) -> std::result::Result<Vec<ProviderCalendar>, ProviderError> {
    let mut calendars = provider.discover_calendars(credential)?;
    if !provider.capabilities().conditional_updates {
        for calendar in &mut calendars {
            if matches!(
                calendar.access_level,
                AccessLevel::Owner | AccessLevel::Writer
            ) {
                calendar.access_level = AccessLevel::Reader;
            }
        }
    }
    Ok(calendars)
}

impl SyncEngine {
    pub fn retry_failed(&self, account_id: &str) -> Result<()> {
        self.database
            .with(|connection| repository::retry_failed(connection, account_id))
    }

    pub fn discover_calendars_with_credential(
        &self,
        account_id: &str,
        credential: &str,
    ) -> Result<Vec<ProviderCalendar>> {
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
        discover(provider, &mut credential).map_err(provider_error)
    }

    pub fn sync_calendar_id(&self, calendar_id: &str) -> Result<SyncReport> {
        let account_id: Option<String> = self.database.with(|connection| {
            connection
                .query_row(
                    "SELECT account_id FROM calendars WHERE id = ?1 AND source != 'local'",
                    [calendar_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(Into::into)
        })?;
        match account_id {
            Some(account_id) => self
                .sync_account_staged(&account_id, None)
                .map_err(StageError::report),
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
