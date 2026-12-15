use super::super::failure::{StageError, SyncFailure};
use super::super::repository::{self, SyncTarget};
use super::SyncEngine;
use super::model::SyncStatus;
use crate::database::Result;
use crate::providers::{
    ProviderAccountIdentity, ProviderAvailability, ProviderCapabilities, ProviderId, ProviderInfo,
};
use rusqlite::OptionalExtension;

impl SyncEngine {
    pub(super) fn collect_status(
        &self,
        target: &SyncTarget,
        statuses: &mut Vec<SyncStatus>,
        failures: &mut Vec<SyncFailure>,
    ) {
        match self.status(target) {
            Ok(status) => statuses.push(status),
            Err(error) => failures.push(StageError::failure_of("read status", &error)),
        }
    }

    pub fn status(&self, target: &SyncTarget) -> Result<SyncStatus> {
        self.database.with(|connection| {
                let (last_success_at, last_attempt_at, error): (Option<String>, Option<String>, Option<String>) = connection.query_row(
                    "SELECT last_success_at, last_attempt_at, last_error_code FROM calendar_sync_state WHERE calendar_id = ?1",
                    [&target.calendar_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                ).optional()?.unwrap_or((None, None, None));
                let pending = connection.query_row(
                    "SELECT count(*) FROM sync_outbox WHERE account_id = ?1 AND calendar_id = ?2 AND status IN ('pending', 'retry', 'processing', 'failed')",
                    rusqlite::params![target.account_id, target.calendar_id], |row| row.get::<_, u32>(0),
                )?;
                let conflicts = connection.query_row(
                    "SELECT count(*) FROM sync_conflicts WHERE account_id = ?1 AND calendar_id = ?2",
                    rusqlite::params![target.account_id, target.calendar_id], |row| row.get::<_, u32>(0),
                )?;
                Ok(SyncStatus { account_id: target.account_id.clone(), calendar_id: target.calendar_id.clone(), last_success_at, last_attempt_at, error, pending_count: pending, conflict_count: conflicts })
            })
    }

    pub fn account_status(&self, account_id: &str) -> Result<Vec<SyncStatus>> {
        let targets = self
            .database
            .with(|connection| repository::targets(connection, account_id))?;
        targets.iter().map(|target| self.status(target)).collect()
    }

    pub fn provider_info(&self) -> Vec<ProviderInfo> {
        [ProviderId::Google, ProviderId::Caldav]
            .into_iter()
            .map(|provider_id| {
                let identity = ProviderAccountIdentity {
                    account_id: String::new(),
                    provider: provider_id,
                    subject: String::new(),
                    authority: None,
                };
                match self.providers.resolve(&identity) {
                    Ok(provider) => ProviderInfo {
                        provider: provider_id,
                        availability: provider.availability(),
                        capabilities: provider.capabilities(),
                    },
                    Err(_) => ProviderInfo {
                        provider: provider_id,
                        availability: ProviderAvailability {
                            available: false,
                            reason: Some("This provider is not available in this build."),
                        },
                        capabilities: ProviderCapabilities {
                            calendar_discovery: false,
                            incremental_sync: false,
                            conditional_updates: false,
                            conditional_deletes: false,
                            idempotent_creation: false,
                        },
                    },
                }
            })
            .collect()
    }
}
