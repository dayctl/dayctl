use std::sync::Arc;
use std::time::{Duration, Instant};

use super::super::super::failure::{AtStage, StageError};
use super::super::super::repository::{self, SyncTarget};
use super::super::SyncEngine;
use super::super::UNAVAILABLE_BUILD;
use super::super::errors::provider_error;
use super::super::model::{SyncOutcome, SyncReport};
use super::{authentication, calendars};
use crate::calendars::repository::{
    confirm_rename, discovered, list, pending_renames, reject_rename, sync_external,
};
use crate::database::{Error, Result};
use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderCredential, ProviderError,
    ProviderErrorKind, ProviderId,
};

impl SyncEngine {
    pub fn sync_account(&self, account_id: &str) -> Result<SyncReport> {
        self.sync_account_staged(account_id, None)
            .map_err(StageError::report)
    }

    pub fn sync_account_with_credential(
        &self,
        account_id: &str,
        access_token: &str,
    ) -> Result<SyncReport> {
        self.sync_account_staged(account_id, Some(access_token))
            .map_err(StageError::report)
    }

    pub(in crate::sync::engine) fn sync_account_staged(
        &self,
        account_id: &str,
        supplied_token: Option<&str>,
    ) -> std::result::Result<SyncReport, StageError> {
        if account_id.is_empty() || account_id.len() > 64 {
            return Err(Error::Invalid("Invalid account identifier.")).at("validate account");
        }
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
        let (identity, targets) = self
            .database
            .with(|connection| {
                let identity = repository::account_identity(connection, account_id)?;
                let targets = repository::targets(connection, account_id)?;
                Ok((identity, targets))
            })
            .at("load account")?;
        if targets
            .iter()
            .any(|target| target.provider != identity.provider.as_str())
        {
            return Err(Error::Invalid(
                "Calendar provider does not match its account.",
            ))
            .at("load account");
        }
        let provider = self
            .providers
            .resolve(&identity)
            .map_err(provider_error)
            .at("resolve provider")?;
        if provider.id() == identity.provider && !provider.availability().available {
            self.database
                .with(|connection| {
                    for target in &targets {
                        repository::record_unavailable(connection, target, UNAVAILABLE_BUILD)?;
                    }
                    Ok(())
                })
                .at("record attempt")?;
        }
        if provider.id() != identity.provider || !provider.availability().available {
            return Err(Error::Invalid(
                "Calendar provider is unavailable for this account.",
            ))
            .at("resolve provider");
        }
        let mut credential = match authentication::authenticate(
            self,
            provider,
            &identity,
            &targets,
            account_id,
            supplied_token,
        ) {
            authentication::AuthenticationResult::Ready(credential) => credential,
            authentication::AuthenticationResult::Failed(report) => return Ok(report),
        };
        let (targets, discovery) = self
            .reconcile_calendars(provider, &mut credential, &identity, targets)
            .at("reconcile calendars")?;
        self.database
            .with(|connection| {
                for target in &targets {
                    repository::record_attempt(connection, target)?;
                }
                Ok(())
            })
            .at("record attempt")?;
        let sqlite_committed = !targets.is_empty();
        let mut report = calendars::synchronize(
            self,
            account_id,
            provider,
            credential,
            targets,
            sqlite_committed,
        );
        match discovery {
            Ok(changed) => report.changed |= changed,
            Err(error) => {
                report.failures.push(StageError::failure_of(
                    "discover calendars",
                    &provider_error(error),
                ));
                if report.outcome == SyncOutcome::Successful {
                    report.outcome = SyncOutcome::PartiallySuccessful;
                }
            }
        }
        Ok(report)
    }
}

const METADATA_REFRESH: Duration = Duration::from_secs(300);

impl SyncEngine {
    fn refresh_due(&self, account_id: &str, identity: &ProviderAccountIdentity) -> bool {
        if identity.provider == ProviderId::Caldav {
            return true;
        }
        let Some(refreshed) = &self.metadata_refresh else {
            return false;
        };
        let refreshed = refreshed.lock().unwrap_or_else(|error| error.into_inner());
        refreshed
            .get(account_id)
            .is_none_or(|last| last.elapsed() >= METADATA_REFRESH)
    }

    fn push_renames(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        account_id: &str,
    ) -> Result<std::result::Result<bool, ProviderError>> {
        let pending = self
            .database
            .with(|connection| pending_renames(connection, account_id))?;
        let mut pushed = false;
        for rename in pending {
            match provider.rename_calendar(
                credential,
                &rename.provider_calendar_id,
                rename.scope,
                &rename.name,
            ) {
                Ok(()) => {
                    pushed = true;
                    self.database
                        .with(|connection| confirm_rename(connection, &rename.id, &rename.name))?;
                }
                Err(error) if renaming_is_final(&error) => {
                    self.database
                        .with(|connection| reject_rename(connection, &rename.id, &rename.name))?;
                }
                Err(error) => return Ok(Err(error)),
            }
        }
        Ok(Ok(pushed))
    }

    fn reconcile_calendars(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        identity: &ProviderAccountIdentity,
        targets: Vec<SyncTarget>,
    ) -> Result<(Vec<SyncTarget>, std::result::Result<bool, ProviderError>)> {
        let pushed = match self.push_renames(provider, credential, &identity.account_id)? {
            Ok(pushed) => pushed,
            Err(error) => return Ok((targets, Err(error))),
        };
        if !pushed && !self.refresh_due(&identity.account_id, identity) {
            return Ok((targets, Ok(false)));
        }
        let found = match provider.discover_calendars(credential) {
            Ok(found) if !found.is_empty() => found,
            Ok(_) => return Ok((targets, Ok(false))),
            Err(error) => return Ok((targets, Err(error))),
        };
        if let Some(refreshed) = &self.metadata_refresh {
            refreshed
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .insert(identity.account_id.clone(), Instant::now());
        }
        self.database.with(|connection| {
            let before = list(connection)?;
            sync_external(
                connection,
                &identity.account_id,
                found.into_iter().map(discovered).collect(),
            )?;
            let changed = list(connection)? != before;
            let targets = repository::targets(connection, &identity.account_id)?;
            Ok((targets, Ok(changed)))
        })
    }
}

fn renaming_is_final(error: &ProviderError) -> bool {
    use ProviderErrorKind as Kind;
    matches!(
        error.kind,
        Kind::Permission | Kind::Rejected | Kind::MissingResource | Kind::Conflict
    )
}
