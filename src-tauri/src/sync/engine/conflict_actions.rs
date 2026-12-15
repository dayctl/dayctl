use std::sync::Arc;

use super::super::conflicts;
use super::super::conflicts::{ConflictDetails, ConflictRecord, ConflictResolution};
use super::super::repository::{self, RemoteEvent};
use super::SyncEngine;
use super::{ConflictResolutionResult, provider_error, provider_event_to_remote};
use crate::database::{Error, Result};

impl SyncEngine {
    pub fn list_conflicts(&self, account_id: Option<&str>) -> Result<Vec<ConflictDetails>> {
        self.database
            .with(|connection| conflicts::list(connection, account_id, self.providers.as_ref()))
    }

    pub fn conflict(&self, conflict_id: &str) -> Result<ConflictDetails> {
        self.database
            .with(|connection| conflicts::get(connection, conflict_id, self.providers.as_ref()))
    }

    pub fn resolve_conflict(
        &self,
        conflict_id: &str,
        revision: &str,
        resolution: ConflictResolution,
    ) -> Result<ConflictResolutionResult> {
        self.resolve(conflict_id, revision, resolution, None)
    }

    #[cfg(test)]
    pub(in crate::sync) fn resolve_with_credential(
        &self,
        conflict_id: &str,
        revision: &str,
        resolution: ConflictResolution,
        token: &str,
    ) -> Result<ConflictResolutionResult> {
        self.resolve(conflict_id, revision, resolution, Some(token))
    }

    fn resolve(
        &self,
        conflict_id: &str,
        revision: &str,
        resolution: ConflictResolution,
        supplied_token: Option<&str>,
    ) -> Result<ConflictResolutionResult> {
        let record = self
            .database
            .with(|connection| conflicts::load_for_resolution(connection, conflict_id, revision))?;
        if !matches!(record.access_level.as_str(), "owner" | "writer")
            && !matches!(resolution, ConflictResolution::UseRemote)
        {
            return Err(Error::Invalid("This calendar is read-only."));
        }
        let account_lock = {
            let mut locks = self
                .account_locks
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            Arc::clone(locks.entry(record.account_id.clone()).or_default())
        };
        let _guard = account_lock
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let identity = self
            .database
            .with(|connection| repository::account_identity(connection, &record.account_id))?;
        let provider = self.providers.resolve(&identity).map_err(provider_error)?;
        let mut credential = provider
            .authenticate(&identity, supplied_token)
            .map_err(provider_error)?;
        let provider_id = record.provider_event_id.clone().ok_or(Error::NotFound)?;
        let current = provider
            .inspect_event(&mut credential, &record.provider_calendar_id, &provider_id)
            .map_err(provider_error)?
            .as_ref()
            .map(provider_event_to_remote);
        if !remote_matches(&record, current.as_ref())? {
            self.database
                .with(|connection| conflicts::refresh(connection, &record, current.as_ref()))?;
            return Err(Error::Conflict);
        }
        let changed = self.database.with(|connection| {
            conflicts::apply(connection, &record, revision, resolution, current.as_ref())
        })?;
        Ok(ConflictResolutionResult {
            queued: matches!(
                resolution,
                ConflictResolution::KeepLocal
                    | ConflictResolution::KeepBoth
                    | ConflictResolution::Retry
            ),
            changed,
        })
    }
}

pub(in crate::sync) fn remote_matches(
    record: &ConflictRecord,
    current: Option<&RemoteEvent>,
) -> Result<bool> {
    let expected = record.remote_value.is_some();
    let current_exists = current.is_some_and(|event| !event.deleted);
    if expected != current_exists {
        return Ok(false);
    }
    if !expected {
        return Ok(true);
    }
    let Some(expected_etag) = record.remote_etag.as_deref() else {
        return Ok(false);
    };
    let Some(current_etag) = current.and_then(|event| event.etag.as_deref()) else {
        return Ok(false);
    };
    Ok(!expected_etag.trim().is_empty()
        && !current_etag.trim().is_empty()
        && current_etag == expected_etag)
}
