use std::sync::{Arc, Mutex, MutexGuard, TryLockError};
use std::time::{Duration, Instant};

use super::SyncEngine;
use super::errors::provider_error;
use crate::accounts::disconnect::{DisconnectOperation, DisconnectStage};
use crate::database::{Error, Result};
use crate::providers::{ProviderAccountIdentity, ProviderError, ProviderErrorKind, SyncReason};

impl SyncEngine {
    pub(crate) fn disconnect_account(
        &self,
        account_id: &str,
        operation: &DisconnectOperation,
        discard: Option<u32>,
        mut progress: impl FnMut(DisconnectStage),
    ) -> Result<(bool, bool)> {
        const LOCK_TIMEOUT: Duration = Duration::from_secs(5);
        let started = Instant::now();
        let account_lock = {
            let mut locks = self
                .account_locks
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            Arc::clone(locks.entry(account_id.to_owned()).or_default())
        };
        let _guard = match acquire_account_lock(&account_lock, LOCK_TIMEOUT, || {
            operation.is_cancelled()
        }) {
            Ok(guard) => guard,
            Err(error) => {
                crate::accounts::disconnect_diagnostics::stage("account_lock", started, "timeout");
                return Err(error);
            }
        };
        crate::accounts::disconnect_diagnostics::stage("account_lock", started, "ok");
        if operation.is_cancelled() {
            return Err(Error::Invalid("Account disconnection was cancelled."));
        }

        let started = Instant::now();
        let prepared = self.database.with(|connection| {
            crate::accounts::repository::prepare_disconnect(connection, account_id, discard)
        });
        crate::accounts::disconnect_diagnostics::stage(
            "database_preflight",
            started,
            if prepared.is_ok() { "ok" } else { "failed" },
        );
        let (identity, has_calendars) = prepared?;
        if operation.is_cancelled() {
            return Err(Error::Invalid("Account disconnection was cancelled."));
        }

        if !operation.begin_irreversible_work() {
            return Err(Error::Invalid("Account disconnection was cancelled."));
        }
        progress(DisconnectStage::Disconnecting);
        let started = Instant::now();
        let resolved = match self.providers.resolve(&identity) {
            Ok(provider) if provider.id() == identity.provider => Ok(Some(provider)),
            Err(error) if error.kind != ProviderErrorKind::Unavailable => {
                Err(provider_error(error))
            }
            _ => Ok(None),
        };
        crate::accounts::disconnect_diagnostics::stage(
            "provider_resolution",
            started,
            if resolved.is_ok() { "ok" } else { "failed" },
        );
        let provider = resolved?;
        progress(DisconnectStage::RemovingLocalCredentialsAndData);
        let started = Instant::now();
        let disconnected = provider.map_or_else(
            || forget_credentials(&identity),
            |provider| provider.disconnect(&identity),
        );
        crate::accounts::disconnect_diagnostics::stage(
            "provider_disconnect",
            started,
            if disconnected.is_ok() { "ok" } else { "failed" },
        );
        let revoked = match disconnected {
            Ok(revoked) => revoked,
            Err(error) => {
                if error.reason == SyncReason::CredentialRemovalFailed {
                    let _ = self.database.with(|connection| {
                        crate::accounts::repository::update_status(
                            connection, account_id, "revoked",
                        )
                    });
                }
                return Err(provider_error(error));
            }
        };

        let started = Instant::now();
        if let Err(error) = self.database.with(|connection| {
            crate::accounts::repository::disconnect(connection, account_id, discard)
        }) {
            let _ = self.database.with(|connection| {
                crate::accounts::repository::update_status(connection, account_id, "revoked")
            });
            crate::accounts::disconnect_diagnostics::stage("database_cleanup", started, "failed");
            return Err(error);
        }
        crate::accounts::disconnect_diagnostics::stage("database_cleanup", started, "ok");
        Ok((revoked, has_calendars))
    }
}

fn forget_credentials(
    identity: &ProviderAccountIdentity,
) -> std::result::Result<bool, ProviderError> {
    #[cfg(target_os = "macos")]
    crate::accounts::credentials::remove_all(identity).map_err(|_| {
        ProviderError::new(
            ProviderErrorKind::TemporarilyUnavailable,
            SyncReason::CredentialRemovalFailed,
        )
    })?;
    #[cfg(not(target_os = "macos"))]
    let _ = identity;

    Ok(false)
}

fn acquire_account_lock<'a>(
    lock: &'a Mutex<()>,
    timeout: Duration,
    cancelled: impl Fn() -> bool,
) -> Result<MutexGuard<'a, ()>> {
    let started = Instant::now();
    loop {
        match lock.try_lock() {
            Ok(guard) => return Ok(guard),
            Err(TryLockError::Poisoned(error)) => return Ok(error.into_inner()),
            Err(TryLockError::WouldBlock) if started.elapsed() >= timeout => {
                return Err(Error::Busy);
            }
            Err(TryLockError::WouldBlock) if cancelled() => {
                return Err(Error::Invalid("Account disconnection was cancelled."));
            }
            Err(TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}

#[cfg(test)]
#[path = "disconnect_tests.rs"]
mod tests;
