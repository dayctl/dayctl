use super::super::super::super::repository::{self, SyncTarget};
use super::super::super::SyncEngine;
use super::super::super::accounts::discover;
use crate::accounts::repository::set_scheduling_addresses;
use crate::calendars::repository::{
    confirm_rename, discovered, list, pending_renames, reject_rename, sync_external,
};
use crate::database::Result;
use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderCredential, ProviderError, ProviderErrorKind,
};
use std::time::{Duration, Instant};

pub(super) const METADATA_REFRESH: Duration = Duration::from_secs(300);

pub(super) fn renaming_is_final(error: &ProviderError) -> bool {
    use ProviderErrorKind as Kind;
    matches!(
        error.kind,
        Kind::Permission | Kind::Rejected | Kind::MissingResource | Kind::Conflict
    )
}

impl SyncEngine {
    pub(crate) fn expire_metadata(&self, account_id: &str) {
        if let Some(refreshed) = &self.metadata_refresh {
            refreshed
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .remove(account_id);
        }
    }

    pub(super) fn refresh_requested(&self, account_id: &str) -> bool {
        self.metadata_refresh.as_ref().is_some_and(|refreshed| {
            !refreshed
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .contains_key(account_id)
        })
    }

    pub(super) fn metadata_refreshed(&self, account_id: &str) {
        if let Some(refreshed) = &self.metadata_refresh {
            refreshed
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .insert(account_id.to_owned(), Instant::now());
        }
    }

    pub(super) fn refresh_due(&self, account_id: &str) -> bool {
        let Some(refreshed) = &self.metadata_refresh else {
            return false;
        };
        let refreshed = refreshed.lock().unwrap_or_else(|error| error.into_inner());
        refreshed
            .get(account_id)
            .is_none_or(|last| last.elapsed() >= METADATA_REFRESH)
    }

    pub(super) fn push_renames(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        account_id: &str,
    ) -> Result<std::result::Result<bool, ProviderError>> {
        let pending = self
            .database
            .with(|connection| pending_renames(connection, account_id))?;
        let allowed = provider.capabilities().rename_calendars
            || self.database.with(|connection| {
                crate::accounts::repository::manages_calendars(connection, account_id)
            })?;
        let mut pushed = false;
        for rename in pending {
            if !allowed {
                self.database
                    .with(|connection| reject_rename(connection, &rename.id, &rename.name))?;
                continue;
            }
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

    pub(super) fn reconcile_calendars(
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
        if !pushed && !self.refresh_due(&identity.account_id) {
            return Ok((targets, Ok(false)));
        }
        if !provider.capabilities().calendar_discovery {
            self.metadata_refreshed(&identity.account_id);
            return Ok((targets, Ok(pushed)));
        }
        let found = match discover(provider, credential) {
            Ok(found) if !found.is_empty() => found,
            Ok(_) => return Ok((targets, Ok(false))),
            Err(error) => return Ok((targets, Err(error))),
        };
        self.metadata_refreshed(&identity.account_id);
        let addresses = provider.scheduling_addresses(credential).unwrap_or(None);
        self.database.with(|connection| {
            let before = list(connection)?;
            if let Some(addresses) = &addresses {
                set_scheduling_addresses(connection, &identity.account_id, addresses)?;
            }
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
