use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use rusqlite::OptionalExtension;
use serde::Serialize;

use crate::database::{Database, Error, Result};
use crate::providers::{
    CalendarProvider, ProviderAccountIdentity, ProviderAvailability, ProviderCapabilities,
    ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent, ProviderId, ProviderInfo,
    ProviderResolver, SyncCursor,
};

use super::conflicts::{self, ConflictDetails, ConflictRecord, ConflictResolution};
use super::failure::{AtStage, StageError, SyncFailure};
use super::repository::{self, EventChanges, RemoteEvent, SyncTarget};

const MAX_PAGES: usize = 1000;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub account_id: String,
    pub calendar_id: String,
    pub last_success_at: Option<String>,
    pub last_attempt_at: Option<String>,
    pub error: Option<String>,
    pub pending_count: u32,
    pub conflict_count: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SyncOutcome {
    Successful,
    PartiallySuccessful,
    Failed,
    Deferred,
    Coalesced,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub outcome: SyncOutcome,
    pub accounts_processed: usize,
    pub statuses: Vec<SyncStatus>,
    pub changed: bool,
    pub sqlite_committed: bool,
    pub inserted: usize,
    pub updated: usize,
    pub deleted: usize,
    pub full_syncs: usize,
    pub incremental_syncs: usize,
    pub successful_calendars: usize,
    pub deferred_calendars: usize,
    #[serde(skip)]
    pub failures: Vec<SyncFailure>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictResolutionResult {
    pub queued: bool,
    pub changed: bool,
}

pub struct SyncEngine {
    database: Arc<Database>,
    providers: Arc<dyn ProviderResolver>,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
}

pub(crate) fn empty_report(outcome: SyncOutcome) -> SyncReport {
    SyncReport {
        outcome,
        accounts_processed: 0,
        statuses: Vec::new(),
        changed: false,
        sqlite_committed: false,
        inserted: 0,
        updated: 0,
        deleted: 0,
        full_syncs: 0,
        incremental_syncs: 0,
        successful_calendars: 0,
        deferred_calendars: 0,
        failures: Vec::new(),
    }
}

impl SyncEngine {
    pub fn new(database: Arc<Database>) -> Self {
        #[cfg(target_os = "macos")]
        let providers = Arc::new(
            crate::providers::google::GoogleProviderResolver::production()
                .expect("fixed Google API URL is valid"),
        );
        #[cfg(not(target_os = "macos"))]
        let providers = Arc::new(UnavailableProviderResolver);
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
        }
    }

    #[cfg(test)]
    fn with_resolver(database: Arc<Database>, providers: Arc<dyn ProviderResolver>) -> Self {
        Self {
            database,
            providers,
            account_locks: Mutex::new(HashMap::new()),
        }
    }

    #[cfg(test)]
    pub(super) fn with_api(
        database: Arc<Database>,
        api: crate::providers::google::GoogleApi,
    ) -> Self {
        let provider = crate::providers::google::GoogleProvider::with_api(api, None);
        Self::with_resolver(
            database,
            Arc::new(crate::providers::google::GoogleProviderResolver::with_provider(provider)),
        )
    }

    #[cfg(test)]
    fn with_api_and_tokens(
        database: Arc<Database>,
        api: crate::providers::google::GoogleApi,
        tokens: Arc<crate::accounts::token::GoogleTokenManager>,
    ) -> Self {
        let provider = crate::providers::google::GoogleProvider::with_api(api, Some(tokens));
        Self::with_resolver(
            database,
            Arc::new(crate::providers::google::GoogleProviderResolver::with_provider(provider)),
        )
    }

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
            return Err(Error::Provider(ProviderErrorKind::Unavailable));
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
            return Err(Error::Provider(ProviderErrorKind::Unavailable));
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
            .authenticate(&identity, None)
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

    fn sync_account_staged(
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
        if provider.id() != identity.provider || !provider.availability().available {
            return Err(Error::Invalid(
                "Calendar provider is unavailable for this account.",
            ))
            .at("resolve provider");
        }
        let mut credential = match provider.authenticate(&identity, supplied_token) {
            Ok(credential) => credential,
            Err(error) => {
                let mut saved = false;
                let mut failures = Vec::new();
                if error.kind == ProviderErrorKind::Authentication {
                    match self.database.with(|connection| {
                        repository::mark_reconnect_required(connection, account_id)
                    }) {
                        Ok(()) => saved = true,
                        Err(unsaved) => failures.push(StageError::failure_of(
                            "mark account for reconnection",
                            &unsaved,
                        )),
                    }
                }
                let mapped = provider_error(error);
                failures.insert(0, StageError::failure_of("authenticate", &mapped));
                let mut statuses = Vec::with_capacity(targets.len());
                for target in &targets {
                    saved |= record_target_error(&self.database, target, &mapped);
                    self.collect_status(target, &mut statuses, &mut failures);
                }
                return Ok(SyncReport {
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
                });
            }
        };
        self.database
            .with(|connection| {
                for target in &targets {
                    repository::record_attempt(connection, target)?;
                }
                Ok(())
            })
            .at("record attempt")?;
        let sqlite_committed = !targets.is_empty();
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
                self.collect_status(&target, &mut statuses, &mut failures);
                continue;
            }
            if target.sync_token.is_some() {
                incremental_syncs += 1;
            } else {
                full_syncs += 1;
            }
            let mut outbox_changes = EventChanges::default();
            let outbox_result =
                self.process_outbox(provider, &mut credential, &target, &mut outbox_changes);
            changed |=
                outbox_changes.inserted + outbox_changes.updated + outbox_changes.deleted > 0;
            totals.add(outbox_changes);
            if let Err(error) = &outbox_result {
                failed_calendars += 1;
                failures.push(StageError::failure_of("process outbox", error));
                record_target_error(&self.database, &target, error);
                if matches!(error, Error::Provider(ProviderErrorKind::Authentication)) {
                    let _ = self.database.with(|connection| {
                        crate::accounts::repository::update_status(
                            connection, account_id, "revoked",
                        )
                    });
                }
                account_blocked = is_account_wide(error);
            }
            if account_blocked {
                self.collect_status(&target, &mut statuses, &mut failures);
                break;
            }
            let mut calendar_changes = EventChanges::default();
            let result =
                self.sync_calendar(provider, &mut credential, &target, &mut calendar_changes);
            changed |=
                calendar_changes.inserted + calendar_changes.updated + calendar_changes.deleted > 0;
            totals.add(calendar_changes);
            match result {
                Ok(()) => {
                    successes += 1;
                    let _ = self.database.with(|connection| {
                        crate::accounts::repository::update_status(
                            connection,
                            account_id,
                            "connected",
                        )
                    });
                }
                Err(error) => {
                    failed_calendars += 1;
                    failures.push(StageError::failure_of("synchronize calendar", &error));
                    record_target_error(&self.database, &target, &error);
                    if matches!(error, Error::Provider(ProviderErrorKind::Authentication)) {
                        let _ = self.database.with(|connection| {
                            crate::accounts::repository::update_status(
                                connection, account_id, "revoked",
                            )
                        });
                    }
                    account_blocked = is_account_wide(&error);
                }
            }
            self.collect_status(&target, &mut statuses, &mut failures);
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
        Ok(SyncReport {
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
        })
    }

    fn process_outbox(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        changes: &mut EventChanges,
    ) -> Result<()> {
        if !matches!(target.access_level.as_str(), "owner" | "writer") {
            return Ok(());
        }
        let items = self
            .database
            .with(|connection| repository::pending_outbox(connection, target))?;
        for item in items {
            if !self
                .database
                .with(|connection| repository::claim_outbox(connection, &item))?
            {
                continue;
            }
            let mutation = match provider.decode_mutation(&item.mutation) {
                Ok(mutation) => mutation,
                Err(error) => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "failed", None)
                    })?;
                    return Err(provider_error(error));
                }
            };
            let result = match (item.operation.as_str(), mutation) {
                ("create", crate::providers::StoredMutationV1::Upsert { event }) => provider
                    .create_event(
                        credential,
                        &item.provider_calendar_id,
                        &event,
                        &item.event_id,
                    ),
                ("update", crate::providers::StoredMutationV1::Upsert { event }) => {
                    let Some(remote_id) = item.provider_event_id.as_deref() else {
                        self.database.with(|connection| {
                            repository::fail_outbox(connection, &item, "failed", None)
                        })?;
                        continue;
                    };
                    let Some(etag) = item.base_etag.as_deref() else {
                        match provider.inspect_event(
                            credential,
                            &item.provider_calendar_id,
                            remote_id,
                        ) {
                            Ok(remote) => {
                                let remote = remote.as_ref().map(provider_event_to_remote);
                                self.database.with(|connection| {
                                    repository::record_outbox_conflict(
                                        connection,
                                        &item,
                                        remote.as_ref(),
                                    )
                                })?;
                                changes.updated += 1;
                                continue;
                            }
                            Err(error) => {
                                self.database.with(|connection| {
                                    repository::fail_outbox(
                                        connection,
                                        &item,
                                        "retry",
                                        error.retry_after,
                                    )
                                })?;
                                return Err(provider_error(error));
                            }
                        }
                    };
                    provider.update_event(
                        credential,
                        &item.provider_calendar_id,
                        remote_id,
                        &event,
                        etag,
                    )
                }
                ("delete", crate::providers::StoredMutationV1::Delete { provider_event_id }) => {
                    let Some(remote_id) = item
                        .provider_event_id
                        .as_deref()
                        .or(provider_event_id.as_deref())
                    else {
                        self.database.with(|connection| {
                            repository::fail_outbox(connection, &item, "failed", None)
                        })?;
                        continue;
                    };
                    let Some(etag) = item.base_etag.as_deref() else {
                        match provider.inspect_event(
                            credential,
                            &item.provider_calendar_id,
                            remote_id,
                        ) {
                            Ok(None) => {
                                self.database.with(|connection| {
                                    repository::complete_outbox(connection, &item, None)
                                })?;
                                changes.deleted += 1;
                                continue;
                            }
                            Ok(Some(remote)) => {
                                let remote = provider_event_to_remote(&remote);
                                self.database.with(|connection| {
                                    repository::record_outbox_conflict(
                                        connection,
                                        &item,
                                        Some(&remote),
                                    )
                                })?;
                                changes.updated += 1;
                                continue;
                            }
                            Err(error) => {
                                self.database.with(|connection| {
                                    repository::fail_outbox(
                                        connection,
                                        &item,
                                        "retry",
                                        error.retry_after,
                                    )
                                })?;
                                return Err(provider_error(error));
                            }
                        }
                    };
                    match provider.delete_event(
                        credential,
                        &item.provider_calendar_id,
                        remote_id,
                        etag,
                    ) {
                        Ok(()) => {
                            self.database.with(|connection| {
                                repository::complete_outbox(connection, &item, None)
                            })?;
                            changes.deleted += 1;
                            continue;
                        }
                        Err(error) => Err(error),
                    }
                }
                _ => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "failed", None)
                    })?;
                    continue;
                }
            };
            match result {
                Ok(remote) => {
                    let mapped = provider_event_to_remote(&remote);
                    self.database.with(|connection| {
                        repository::complete_outbox(connection, &item, Some(&mapped))
                    })?;
                    if item.operation == "create" {
                        changes.inserted += 1;
                    } else {
                        changes.updated += 1;
                    }
                }
                Err(error) if error.kind == ProviderErrorKind::Conflict => {
                    let inspected = match item.provider_event_id.as_deref() {
                        Some(remote_id) => match provider.inspect_event(
                            credential,
                            &item.provider_calendar_id,
                            remote_id,
                        ) {
                            Ok(remote) => remote.map(|event| provider_event_to_remote(&event)),
                            Err(error) => {
                                self.database.with(|connection| {
                                    repository::fail_outbox(
                                        connection,
                                        &item,
                                        "retry",
                                        error.retry_after,
                                    )
                                })?;
                                return Err(provider_error(error));
                            }
                        },
                        None => None,
                    };
                    self.database.with(|connection| {
                        repository::record_outbox_conflict(connection, &item, inspected.as_ref())
                    })?;
                    changes.updated += 1;
                }
                Err(error)
                    if matches!(
                        error.kind,
                        ProviderErrorKind::Permission
                            | ProviderErrorKind::MissingResource
                            | ProviderErrorKind::MalformedResponse
                    ) =>
                {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "failed", None)
                    })?;
                }
                Err(error) if error.kind == ProviderErrorKind::Authentication => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "retry", error.retry_after)
                    })?;
                    return Err(provider_error(error));
                }
                Err(error) => {
                    self.database.with(|connection| {
                        repository::fail_outbox(connection, &item, "retry", error.retry_after)
                    })?;
                }
            }
        }
        Ok(())
    }

    fn sync_calendar(
        &self,
        provider: &dyn CalendarProvider,
        credential: &mut ProviderCredential,
        target: &SyncTarget,
        changes: &mut EventChanges,
    ) -> Result<()> {
        let mut full = target.sync_token.is_none();
        let mut generation = if full {
            self.database
                .with(|connection| repository::begin_full_sync(connection, target))?
        } else {
            target.generation
        };
        let mut cursor = target.sync_token.clone().map(SyncCursor);
        for attempt in 0..=1 {
            let mut page_token: Option<String> = None;
            let mut pages = 0;
            loop {
                pages += 1;
                if pages > MAX_PAGES {
                    return Err(Error::Invalid(
                        "Calendar exceeded the synchronization page limit.",
                    ));
                }
                let page = match provider.synchronize_page(
                    credential,
                    &target.provider_calendar_id,
                    cursor.as_ref(),
                    page_token.as_deref(),
                    target.access_level == "freeBusyReader",
                ) {
                    Ok(page) => page,
                    Err(error)
                        if error.kind == ProviderErrorKind::CursorExpired
                            && !full
                            && attempt == 0 =>
                    {
                        full = true;
                        generation = self
                            .database
                            .with(|connection| repository::begin_full_sync(connection, target))?;
                        cursor = None;
                        break;
                    }
                    Err(error) => {
                        if let Some(delay) = error.retry_after {
                            self.database.with(|connection| {
                                repository::set_retry_after(connection, target, delay)
                            })?;
                        }
                        return Err(provider_error(error));
                    }
                };
                let next_page = page.next_page;
                let next_cursor = page.next_cursor;
                let mapped = page
                    .events
                    .iter()
                    .map(provider_event_to_remote)
                    .collect::<Vec<_>>();
                changes.add(self.database.with(|connection| {
                    repository::persist_page(connection, target, generation, mapped)
                })?);
                if let Some(next) = next_page {
                    page_token = Some(next);
                    continue;
                }
                let cursor = next_cursor.ok_or(Error::Invalid(
                    "Calendar provider did not return a synchronization cursor.",
                ))?;
                changes.add(self.database.with(|connection| {
                    repository::finish_sync(connection, target, generation, &cursor.0, full)
                })?);
                return Ok(());
            }
        }
        Err(Error::Invalid(
            "Calendar synchronization cursor expired repeatedly.",
        ))
    }

    /// Status is read after writes are committed, so a failed read is reported
    /// without discarding what the synchronization already changed.
    fn collect_status(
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

fn provider_error(error: ProviderError) -> Error {
    Error::Provider(error.kind)
}

fn is_account_wide(error: &Error) -> bool {
    matches!(
        error,
        Error::Provider(
            ProviderErrorKind::Authentication
                | ProviderErrorKind::RateLimited
                | ProviderErrorKind::TemporarilyUnavailable
        )
    )
}

fn record_target_error(database: &Database, target: &SyncTarget, error: &Error) -> bool {
    let code = match error {
        Error::Invalid(message) => *message,
        Error::Provider(ProviderErrorKind::Authentication) => "provider_authentication",
        Error::Provider(ProviderErrorKind::Permission) => "provider_permission",
        Error::Provider(ProviderErrorKind::RateLimited) => "provider_rate_limited",
        Error::Provider(ProviderErrorKind::CursorExpired) => "provider_cursor_expired",
        Error::Provider(ProviderErrorKind::MissingResource) => "provider_missing_resource",
        Error::Provider(ProviderErrorKind::Conflict) => "provider_conflict",
        Error::Provider(ProviderErrorKind::MalformedResponse) => "provider_invalid_response",
        Error::Provider(ProviderErrorKind::Network | ProviderErrorKind::TemporarilyUnavailable) => {
            "provider_unavailable"
        }
        Error::Provider(ProviderErrorKind::Account | ProviderErrorKind::Unavailable) => {
            "provider_unavailable"
        }
        _ => "Calendar synchronization failed.",
    };
    let saved = database
        .with(|connection| repository::record_error(connection, target, code))
        .is_ok();
    if !saved {
        eprintln!("[yellowey] sync status could not be saved");
    }
    saved
}

fn provider_event_to_remote(event: &ProviderEvent) -> RemoteEvent {
    RemoteEvent {
        provider_event_id: event.provider_event_id.clone(),
        etag: event.etag.clone(),
        payload: event.provider_payload.clone(),
        recurrence: event.recurrence.clone(),
        content: event.event.clone(),
        deleted: event.deleted,
        created_at: event.created_at.clone(),
        updated_at: event.updated_at.clone(),
    }
}

fn remote_matches(record: &ConflictRecord, current: Option<&RemoteEvent>) -> Result<bool> {
    let expected = record.remote_value.is_some();
    let current_exists = current.is_some_and(|event| !event.deleted);
    if expected != current_exists {
        return Ok(false);
    }
    if !expected {
        return Ok(true);
    }
    Ok(record.remote_etag.is_some()
        && current.and_then(|event| event.etag.as_ref()) == record.remote_etag.as_ref())
}

#[cfg(not(target_os = "macos"))]
struct UnavailableProviderResolver;

#[cfg(not(target_os = "macos"))]
impl ProviderResolver for UnavailableProviderResolver {
    fn resolve(
        &self,
        _identity: &crate::providers::ProviderAccountIdentity,
    ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
        Err(ProviderError {
            kind: ProviderErrorKind::Unavailable,
            retry_after: None,
        })
    }
}

#[cfg(test)]
fn stable_google_event_id(local_id: &str) -> Result<String> {
    uuid::Uuid::parse_str(local_id)
        .map(|id| id.simple().to_string())
        .map_err(|_| Error::Invalid("Invalid local event identifier."))
}

#[cfg(test)]
fn map_event(
    event: crate::providers::google::GoogleEvent,
    free_busy: bool,
) -> std::result::Result<RemoteEvent, ()> {
    crate::providers::google::map_google_event(event, free_busy)
        .map(|event| provider_event_to_remote(&event))
        .map_err(|_| ())
}

#[cfg(test)]
fn map_range(
    start: &crate::providers::google::GoogleEventDateTime,
    end: &crate::providers::google::GoogleEventDateTime,
) -> Option<(bool, String, String)> {
    match (&start.date, &end.date, &start.date_time, &end.date_time) {
        (Some(start), Some(end), None, None) => Some((true, start.clone(), end.clone())),
        (None, None, Some(start), Some(end)) => {
            let normalize = |value: &str| {
                time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc3339)
                    .ok()
                    .map(|value| {
                        crate::events::validation::format_timestamp(
                            value.to_offset(time::UtcOffset::UTC),
                        )
                    })
            };
            Some((false, normalize(start)?, normalize(end)?))
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::Arc, thread};

    use tiny_http::{Response, Server};
    use uuid::Uuid;

    use super::SyncEngine;
    use super::{map_event, map_range, stable_google_event_id};
    use crate::events::model::EventInput;
    use crate::providers::google::{GoogleEvent, GoogleEventDateTime};
    use crate::providers::{
        CalendarProvider, ProviderAccountIdentity, ProviderAvailability, ProviderCalendar,
        ProviderCapabilities, ProviderCredential, ProviderError, ProviderErrorKind, ProviderEvent,
        ProviderId, ProviderResolver, StoredMutationV1, SyncCursor, SyncPage,
    };
    use serde_json::json;

    struct TempDatabase(PathBuf);

    impl TempDatabase {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("yellowey-sync-{}", Uuid::new_v4())))
        }

        fn path(&self) -> PathBuf {
            self.0.join("calendar.sqlite3")
        }
    }

    impl Drop for TempDatabase {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    struct FakeProvider;
    struct FakeResolver {
        provider: FakeProvider,
    }

    impl ProviderResolver for FakeResolver {
        fn resolve(
            &self,
            identity: &ProviderAccountIdentity,
        ) -> std::result::Result<&dyn CalendarProvider, ProviderError> {
            if identity.provider == ProviderId::Caldav
                && identity.authority.as_deref() == Some("https://dav.example")
            {
                Ok(&self.provider)
            } else {
                Err(ProviderError {
                    kind: ProviderErrorKind::Unavailable,
                    retry_after: None,
                })
            }
        }
    }

    impl CalendarProvider for FakeProvider {
        fn id(&self) -> ProviderId {
            ProviderId::Caldav
        }
        fn availability(&self) -> ProviderAvailability {
            ProviderAvailability {
                available: true,
                reason: None,
            }
        }
        fn capabilities(&self) -> ProviderCapabilities {
            ProviderCapabilities {
                calendar_discovery: true,
                incremental_sync: true,
                conditional_updates: true,
                conditional_deletes: true,
                idempotent_creation: true,
            }
        }
        fn authenticate(
            &self,
            identity: &ProviderAccountIdentity,
            supplied: Option<&str>,
        ) -> std::result::Result<ProviderCredential, ProviderError> {
            Ok(ProviderCredential::new(
                &identity.account_id,
                &identity.subject,
                supplied.unwrap_or("fake-credential").to_owned(),
            ))
        }
        fn discover_calendars(
            &self,
            _: &mut ProviderCredential,
        ) -> std::result::Result<Vec<ProviderCalendar>, ProviderError> {
            Ok(Vec::new())
        }
        fn synchronize_page(
            &self,
            _: &mut ProviderCredential,
            _: &str,
            _: Option<&SyncCursor>,
            page: Option<&str>,
            _: bool,
        ) -> std::result::Result<SyncPage, ProviderError> {
            if page.is_some() {
                return Ok(SyncPage {
                    events: Vec::new(),
                    next_page: None,
                    next_cursor: Some(SyncCursor("fake-cursor".into())),
                });
            }
            Ok(SyncPage {
                events: vec![ProviderEvent {
                    provider_event_id: "fake-event-1".into(),
                    etag: Some("etag-1".into()),
                    provider_payload: "{\"id\":\"fake-event-1\"}".into(),
                    event: Some(EventInput {
                        title: "Fake provider event".into(),
                        starts_at: "2026-12-11T09:00:00Z".into(),
                        ends_at: "2026-12-11T10:00:00Z".into(),
                        ..EventInput::default()
                    }),
                    deleted: false,
                    recurrence: None,
                    created_at: None,
                    updated_at: None,
                }],
                next_page: None,
                next_cursor: Some(SyncCursor("fake-cursor".into())),
            })
        }
        fn decode_mutation(
            &self,
            raw: &str,
        ) -> std::result::Result<StoredMutationV1, ProviderError> {
            crate::providers::StoredMutation::decode(raw)
                .ok()
                .and_then(|decoded| match decoded {
                    crate::providers::DecodedMutation::Versioned(mutation) => Some(mutation),
                    _ => None,
                })
                .ok_or(ProviderError {
                    kind: ProviderErrorKind::MalformedResponse,
                    retry_after: None,
                })
        }
        fn create_event(
            &self,
            _: &mut ProviderCredential,
            _: &str,
            _: &EventInput,
            _: &str,
        ) -> std::result::Result<ProviderEvent, ProviderError> {
            Err(ProviderError {
                kind: ProviderErrorKind::Unavailable,
                retry_after: None,
            })
        }
        fn update_event(
            &self,
            _: &mut ProviderCredential,
            _: &str,
            _: &str,
            _: &EventInput,
            _: &str,
        ) -> std::result::Result<ProviderEvent, ProviderError> {
            Err(ProviderError {
                kind: ProviderErrorKind::Unavailable,
                retry_after: None,
            })
        }
        fn delete_event(
            &self,
            _: &mut ProviderCredential,
            _: &str,
            _: &str,
            _: &str,
        ) -> std::result::Result<(), ProviderError> {
            Err(ProviderError {
                kind: ProviderErrorKind::Unavailable,
                retry_after: None,
            })
        }
        fn inspect_event(
            &self,
            _: &mut ProviderCredential,
            _: &str,
            _: &str,
        ) -> std::result::Result<Option<ProviderEvent>, ProviderError> {
            Ok(None)
        }
        fn decode_event_snapshot(
            &self,
            _: &str,
        ) -> std::result::Result<ProviderEvent, ProviderError> {
            Err(ProviderError {
                kind: ProviderErrorKind::MalformedResponse,
                retry_after: None,
            })
        }
        fn invalidate_credentials(&self, _: &ProviderAccountIdentity) {}
        fn disconnect(
            &self,
            _: &ProviderAccountIdentity,
        ) -> std::result::Result<bool, ProviderError> {
            Ok(true)
        }
    }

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
            Err(crate::database::Error::Provider(
                ProviderErrorKind::Unavailable
            ))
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

    fn add_caldav_calendar(
        database: &crate::database::Database,
        authority: &str,
    ) -> (String, String) {
        database.with(|connection| {
            let account_id = Uuid::new_v4().to_string();
            let calendar_id = Uuid::new_v4().to_string();
            connection.execute("INSERT INTO accounts (id, provider, provider_authority, provider_subject, email, status, created_at, updated_at) VALUES (?1, 'caldav', ?2, 'user-1', 'user@example.test', 'connected', 'now', 'now')", rusqlite::params![account_id, authority])?;
            connection.execute("INSERT INTO calendars (id, account_id, provider_calendar_id, source, name, color, access_level, is_default, visible, sync_enabled, created_at, updated_at) VALUES (?1, ?2, 'remote-calendar', 'caldav', 'Remote', '#123456', 'writer', 0, 1, 1, 'now', 'now')", rusqlite::params![calendar_id, account_id])?;
            Ok((account_id, calendar_id))
        }).unwrap()
    }

    fn add_google_calendar(
        database: &crate::database::Database,
        subject: &str,
        email: &str,
        provider_calendar_id: &str,
    ) -> (String, String) {
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(connection, subject, email, None)
            })
            .unwrap();
        database
            .with(|connection| {
                crate::calendars::repository::sync_google(
                    connection,
                    &account.id,
                    vec![crate::calendars::model::ExternalCalendar {
                        provider_calendar_id: provider_calendar_id.to_owned(),
                        name: provider_calendar_id.to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    }],
                )
            })
            .unwrap();
        let calendar_id = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT id FROM calendars WHERE account_id = ?1",
                        [&account.id],
                        |row| row.get::<_, String>(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        (account.id, calendar_id)
    }

    #[test]
    fn syncs_pages_updates_deletions_without_duplicates_and_survives_restart() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            let responses = [
                (
                    "maxResults=2500",
                    r#"{"items":[{"id":"one","etag":"a","status":"confirmed","summary":"First","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"page-two"}"#,
                ),
                (
                    "pageToken=page-two",
                    r#"{"items":[{"id":"two","etag":"b","status":"confirmed","summary":"Second","start":{"date":"2026-12-08"},"end":{"date":"2026-12-09"}},{"id":"three","etag":"c","status":"confirmed","summary":"Third","start":{"date":"2026-12-09"},"end":{"date":"2026-12-10"}}],"nextSyncToken":"token-one"}"#,
                ),
                (
                    "syncToken=token-one",
                    r#"{"items":[{"id":"one","etag":"a2","status":"confirmed","summary":"Renamed","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"token-two"}"#,
                ),
                (
                    "syncToken=token-two",
                    r#"{"items":[{"id":"two","etag":"b2","status":"cancelled"}],"nextSyncToken":"token-three"}"#,
                ),
            ];
            for (query, body) in responses {
                let request = server.recv().unwrap();
                assert!(request.url().contains(query));
                request.respond(Response::from_string(body)).unwrap();
            }
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    "subject-1",
                    "person@example.com",
                    None,
                )
            })
            .unwrap();
        database
            .with(|connection| {
                crate::calendars::repository::sync_google(
                    connection,
                    &account.id,
                    vec![crate::calendars::model::ExternalCalendar {
                        provider_calendar_id: "calendar@example.com".to_owned(),
                        name: "Work".to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    }],
                )
            })
            .unwrap();
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);

        let initial_report = engine
            .sync_account_with_credential(&account.id, "test-access-token")
            .unwrap();
        assert_eq!(initial_report.inserted, 3);
        assert_eq!(initial_report.outcome, super::SyncOutcome::Successful);
        let first = database.with(crate::events::repository::list).unwrap();
        assert_eq!(first.len(), 3);
        let stable_id = first
            .iter()
            .find(|event| event.content.title == "First")
            .unwrap()
            .id
            .clone();

        let update_report = engine
            .sync_account_with_credential(&account.id, "test-access-token")
            .unwrap();
        assert_eq!(update_report.updated, 1);
        let updated = database.with(crate::events::repository::list).unwrap();
        assert_eq!(updated.len(), 3);
        let renamed = updated
            .iter()
            .find(|event| event.content.title == "Renamed")
            .unwrap();
        assert_eq!(renamed.id, stable_id);
        let links = database
            .with(|connection| {
                Ok(connection.query_row(
                    "SELECT count(*) FROM external_event_links",
                    [],
                    |row| row.get::<_, u32>(0),
                )?)
            })
            .unwrap();
        assert_eq!(links, 3);

        let delete_report = engine
            .sync_account_with_credential(&account.id, "test-access-token")
            .unwrap();
        assert_eq!(delete_report.deleted, 1);
        assert_eq!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            2
        );
        drop(engine);
        drop(database);
        let reopened = crate::database::Database::new(temp.path());
        assert_eq!(
            reopened
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            2
        );
        worker.join().unwrap();
    }

    #[test]
    fn outbox_creates_one_stable_remote_event_and_clears_after_reconciliation() {
        use tiny_http::Method;

        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    "subject-outbox",
                    "person@example.com",
                    None,
                )
            })
            .unwrap();
        database
            .with(|connection| {
                crate::calendars::repository::sync_google(
                    connection,
                    &account.id,
                    vec![crate::calendars::model::ExternalCalendar {
                        provider_calendar_id: "calendar@example.com".to_owned(),
                        name: "Work".to_owned(),
                        access_level: crate::calendars::model::AccessLevel::Writer,
                        color: None,
                    }],
                )
            })
            .unwrap();
        let calendar_id: String = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT id FROM calendars WHERE account_id = ?1",
                        [&account.id],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        let event = database
            .with(|connection| {
                crate::events::repository::create(
                    connection,
                    crate::events::model::EventInput {
                        calendar_id: Some(calendar_id),
                        title: "Local-first".into(),
                        starts_at: "2026-12-07T09:00:00.000Z".into(),
                        ends_at: "2026-12-07T10:00:00.000Z".into(),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        database
            .with(|connection| {
                crate::events::repository::update(
                    connection,
                    &event.id,
                    crate::events::model::EventInput {
                        calendar_id: Some(event.calendar_id.clone()),
                        title: "Edited before sync".into(),
                        starts_at: "2026-12-07T09:00:00.000Z".into(),
                        ends_at: "2026-12-07T10:00:00.000Z".into(),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        drop(database);
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let remote_id = stable_google_event_id(&event.id).unwrap();
        let worker = thread::spawn(move || {
            let get = server.recv().unwrap();
            assert_eq!(get.method(), &Method::Get);
            assert!(get.url().ends_with(&format!("/events/{remote_id}")));
            get.respond(Response::empty(404)).unwrap();
            let mut insert = server.recv().unwrap();
            assert_eq!(insert.method(), &Method::Post);
            let mut body = String::new();
            insert.as_reader().read_to_string(&mut body).unwrap();
            let request: serde_json::Value = serde_json::from_str(&body).unwrap();
            assert_eq!(request["id"], remote_id);
            assert_eq!(request["summary"], "Edited before sync");
            insert.respond(Response::from_string(format!(r#"{{"id":"{remote_id}","etag":"remote-v1","status":"confirmed","summary":"Edited before sync","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}"#)).with_status_code(200)).unwrap();
            let list = server.recv().unwrap();
            assert_eq!(list.method(), &Method::Get);
            list.respond(Response::from_string(format!(r#"{{"items":[{{"id":"{remote_id}","etag":"remote-v1","status":"confirmed","summary":"Edited before sync","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}],"nextSyncToken":"sync-1"}}"#)))
            .unwrap();
            let mut patch = server.recv().unwrap();
            assert_eq!(patch.method(), &Method::Patch);
            assert!(patch.headers().iter().any(
                |header| header.field.equiv("If-Match") && header.value.as_str() == "remote-v1"
            ));
            let mut body = String::new();
            patch.as_reader().read_to_string(&mut body).unwrap();
            assert!(body.contains("Updated"));
            patch.respond(Response::from_string(format!(r#"{{"id":"{remote_id}","etag":"remote-v2","status":"confirmed","summary":"Updated","start":{{"dateTime":"2026-12-07T09:00:00Z"}},"end":{{"dateTime":"2026-12-07T10:00:00Z"}}}}"#)).with_status_code(200)).unwrap();
            server
                .recv()
                .unwrap()
                .respond(Response::from_string(
                    r#"{"items":[],"nextSyncToken":"sync-2"}"#,
                ))
                .unwrap();
            let delete = server.recv().unwrap();
            assert_eq!(delete.method(), &Method::Delete);
            assert!(delete.headers().iter().any(
                |header| header.field.equiv("If-Match") && header.value.as_str() == "remote-v2"
            ));
            delete.respond(Response::empty(204)).unwrap();
            server
                .recv()
                .unwrap()
                .respond(Response::from_string(
                    r#"{"items":[],"nextSyncToken":"sync-3"}"#,
                ))
                .unwrap();
        });
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);
        engine
            .sync_account_with_credential(&account.id, "test-token")
            .unwrap();
        let state = database
            .with(|connection| {
                Ok((
                    connection.query_row(
                        "SELECT count(*) FROM external_event_links WHERE event_id = ?1",
                        [&event.id],
                        |row| row.get::<_, u32>(0),
                    )?,
                    connection.query_row(
                        "SELECT count(*) FROM sync_outbox WHERE event_id = ?1",
                        [&event.id],
                        |row| row.get::<_, u32>(0),
                    )?,
                ))
            })
            .unwrap();
        assert_eq!(state, (1, 0));
        database
            .with(|connection| {
                crate::events::repository::update(
                    connection,
                    &event.id,
                    crate::events::model::EventInput {
                        calendar_id: Some(event.calendar_id.clone()),
                        title: "Updated".into(),
                        starts_at: "2026-12-07T09:00:00.000Z".into(),
                        ends_at: "2026-12-07T10:00:00.000Z".into(),
                        ..Default::default()
                    },
                )
            })
            .unwrap();
        engine
            .sync_account_with_credential(&account.id, "test-token")
            .unwrap();
        assert_eq!(
            database.with(crate::events::repository::list).unwrap()[0]
                .content
                .title,
            "Updated"
        );
        database
            .with(|connection| crate::events::repository::delete(connection, &event.id))
            .unwrap();
        engine
            .sync_account_with_credential(&account.id, "test-token")
            .unwrap();
        assert!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .is_empty()
        );
        worker.join().unwrap();
    }

    #[test]
    fn maps_all_day_timed_cancelled_and_recurring_provider_events() {
        let all_day: GoogleEvent = serde_json::from_value(json!({
            "id": "all-day", "status": "confirmed", "summary": "Trip",
            "start": {"date": "2026-12-07"}, "end": {"date": "2026-12-09"},
            "recurrence": ["RRULE:FREQ=DAILY;COUNT=3"]
        }))
        .unwrap();
        let mapped = map_event(all_day, false).unwrap();
        assert!(mapped.content.unwrap().all_day);
        assert_eq!(
            mapped.recurrence.as_deref(),
            Some("[\"RRULE:FREQ=DAILY;COUNT=3\"]")
        );

        let cancelled: GoogleEvent =
            serde_json::from_value(json!({"id":"gone","status":"cancelled"})).unwrap();
        assert!(map_event(cancelled, false).unwrap().content.is_none());

        let start = GoogleEventDateTime {
            date: None,
            date_time: Some("2026-12-07T09:00:00+01:00".into()),
            time_zone: Some("Europe/Prague".into()),
            extra: Default::default(),
        };
        let end = GoogleEventDateTime {
            date: None,
            date_time: Some("2026-12-07T10:00:00+01:00".into()),
            time_zone: Some("Europe/Prague".into()),
            extra: Default::default(),
        };
        assert_eq!(
            map_range(&start, &end).unwrap(),
            (
                false,
                "2026-12-07T08:00:00.000Z".into(),
                "2026-12-07T09:00:00.000Z".into()
            )
        );
    }

    #[test]
    fn malformed_event_does_not_delete_cached_event_or_advance_cursor() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            let first = server.recv().unwrap();
            first.respond(Response::from_string(
                r#"{"items":[{"id":"kept","etag":"v1","summary":"Cached","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v1"}"#,
            )).unwrap();
            let next = server.recv().unwrap();
            assert!(next.url().contains("syncToken=cursor-v1"));
            next.respond(Response::from_string(
                r#"{"items":[{"id":"kept","etag":"v2","summary":"Malformed"}],"nextSyncToken":"cursor-v2"}"#,
            )).unwrap();
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, _) = add_google_calendar(
            &database,
            "subject-malformed",
            "malformed@example.com",
            "calendar-malformed",
        );
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);
        engine
            .sync_account_with_credential(&account_id, "test-token")
            .unwrap();
        let last_success: String = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT last_success_at FROM calendar_sync_state",
                        [],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        let failed = engine
            .sync_account_with_credential(&account_id, "test-token")
            .unwrap();
        assert_eq!(failed.outcome, super::SyncOutcome::Failed);
        let events = database.with(crate::events::repository::list).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].content.title, "Cached");
        let cursor: String = database
            .with(|connection| {
                connection
                    .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                        row.get(0)
                    })
                    .map_err(Into::into)
            })
            .unwrap();
        assert_eq!(cursor, "cursor-v1");
        let after_failure: String = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT last_success_at FROM calendar_sync_state",
                        [],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        assert_eq!(after_failure, last_success);
        worker.join().unwrap();
    }

    #[test]
    fn expired_cursor_rebuilds_calendar_without_replacing_local_identity() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            let initial = server.recv().unwrap();
            assert!(!initial.url().contains("syncToken="));
            initial.respond(Response::from_string(
                r#"{"items":[{"id":"stable-remote","etag":"v1","summary":"Before rebuild","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v1"}"#,
            )).unwrap();
            let expired = server.recv().unwrap();
            assert!(expired.url().contains("syncToken=cursor-v1"));
            expired
                .respond(Response::from_string("{}").with_status_code(410))
                .unwrap();
            let rebuild = server.recv().unwrap();
            assert!(!rebuild.url().contains("syncToken="));
            rebuild.respond(Response::from_string(
                r#"{"items":[{"id":"stable-remote","etag":"v2","summary":"After rebuild","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"cursor-v2"}"#,
            )).unwrap();
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, _) = add_google_calendar(
            &database,
            "subject-expired-cursor",
            "cursor@example.com",
            "calendar-expired-cursor",
        );
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);
        engine
            .sync_account_with_credential(&account_id, "test-token")
            .unwrap();
        let event_id = database
            .with(|connection| {
                connection
                    .query_row("SELECT id FROM events", [], |row| row.get::<_, String>(0))
                    .map_err(Into::into)
            })
            .unwrap();

        let report = engine
            .sync_account_with_credential(&account_id, "test-token")
            .unwrap();

        assert_eq!(report.outcome, super::SyncOutcome::Successful);
        assert_eq!(report.updated, 1);
        let events = database.with(crate::events::repository::list).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].id, event_id);
        assert_eq!(events[0].content.title, "After rebuild");
        let cursor: String = database
            .with(|connection| {
                connection
                    .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                        row.get(0)
                    })
                    .map_err(Into::into)
            })
            .unwrap();
        assert_eq!(cursor, "cursor-v2");
        worker.join().unwrap();
    }

    #[test]
    fn committed_pages_are_reported_when_a_later_page_fails() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            let first = server.recv().unwrap();
            first.respond(Response::from_string(
                r#"{"items":[{"id":"committed","etag":"v1","summary":"Committed","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextPageToken":"second"}"#,
            )).unwrap();
            let second = server.recv().unwrap();
            second.respond(Response::from_string(
                r#"{"items":[{"id":"invalid","summary":"Missing dates"}],"nextSyncToken":"must-not-commit"}"#,
            )).unwrap();
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, _) = add_google_calendar(
            &database,
            "subject-partial-page",
            "partial@example.com",
            "calendar-partial-page",
        );
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);
        let report = engine
            .sync_account_with_credential(&account_id, "test-token")
            .unwrap();
        assert_eq!(report.outcome, super::SyncOutcome::Failed);
        assert!(report.changed);
        assert!(report.sqlite_committed);
        assert_eq!(report.inserted, 1);
        assert_eq!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            1
        );
        let cursor: Option<String> = database
            .with(|connection| {
                connection
                    .query_row("SELECT sync_token FROM calendar_sync_state", [], |row| {
                        row.get(0)
                    })
                    .map_err(Into::into)
            })
            .unwrap();
        assert_eq!(cursor, None);
        worker.join().unwrap();
    }

    #[test]
    fn forbidden_calendar_does_not_block_healthy_calendars() {
        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            for _ in 0..2 {
                let request = server.recv().unwrap();
                if request.url().contains("calendar-bad") {
                    request
                        .respond(
                            Response::from_string(
                                r#"{"error":{"errors":[{"reason":"forbidden"}]}}"#,
                            )
                            .with_status_code(403),
                        )
                        .unwrap();
                } else {
                    request.respond(Response::from_string(
                        r#"{"items":[{"id":"healthy","etag":"h1","summary":"Healthy","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"healthy-cursor"}"#,
                    )).unwrap();
                }
            }
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let account = database
            .with(|connection| {
                crate::accounts::repository::upsert_google(
                    connection,
                    "subject-two-calendars",
                    "two@example.com",
                    None,
                )
            })
            .unwrap();
        database
            .with(|connection| {
                crate::calendars::repository::sync_google(
                    connection,
                    &account.id,
                    ["calendar-bad", "calendar-good"]
                        .into_iter()
                        .map(|id| crate::calendars::model::ExternalCalendar {
                            provider_calendar_id: id.to_owned(),
                            name: id.to_owned(),
                            access_level: crate::calendars::model::AccessLevel::Writer,
                            color: None,
                        })
                        .collect(),
                )
            })
            .unwrap();
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let engine = SyncEngine::with_api(database.clone(), api);
        let report = engine
            .sync_account_with_credential(&account.id, "test-token")
            .unwrap();
        assert_eq!(
            report.outcome,
            super::SyncOutcome::PartiallySuccessful,
            "{report:?}"
        );
        assert_eq!(report.successful_calendars, 1);
        assert_eq!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            1
        );
        worker.join().unwrap();
    }

    #[test]
    fn one_failed_account_does_not_block_other_accounts() {
        use crate::accounts::{
            credentials::{CredentialError, CredentialStore},
            token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher},
        };

        struct Credentials;
        impl CredentialStore for Credentials {
            fn get(&self, _: &str) -> Result<String, CredentialError> {
                Ok("refresh".into())
            }
            fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
            fn remove(&self, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
        }
        struct Refresher;
        impl TokenRefresher for Refresher {
            fn refresh(&self, _: &str) -> Result<crate::accounts::token::TokenGrant, TokenFailure> {
                Ok(TokenGrant {
                    access_token: "test-token".into(),
                    expires_in: std::time::Duration::from_secs(3600),
                    refresh_token: None,
                })
            }
        }

        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            for _ in 0..2 {
                let request = server.recv().unwrap();
                if request.url().contains("calendar-first") {
                    request
                        .respond(Response::from_string("{} ").with_status_code(403))
                        .unwrap();
                } else {
                    request.respond(Response::from_string(
                        r#"{"items":[{"id":"other-account-event","etag":"v1","summary":"Other account","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"other-cursor"}"#,
                    )).unwrap();
                }
            }
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        add_google_calendar(
            &database,
            "subject-first",
            "first@example.com",
            "calendar-first",
        );
        add_google_calendar(
            &database,
            "subject-second",
            "second@example.com",
            "calendar-second",
        );
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let tokens = Arc::new(GoogleTokenManager::new(
            Arc::new(Credentials),
            Arc::new(Refresher),
        ));
        let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);
        let report = engine.sync_all_connected().unwrap();
        assert_eq!(
            report.outcome,
            super::SyncOutcome::PartiallySuccessful,
            "{report:?}"
        );
        assert_eq!(report.successful_calendars, 1);
        assert_eq!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            1
        );
        worker.join().unwrap();
    }

    #[test]
    fn unauthorized_read_refreshes_once_before_requiring_reconnection() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        use crate::accounts::{
            credentials::{CredentialError, CredentialStore},
            token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher},
        };

        struct Credentials;
        impl CredentialStore for Credentials {
            fn get(&self, _: &str) -> Result<String, CredentialError> {
                Ok("refresh".into())
            }
            fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
            fn remove(&self, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
        }
        struct Refresher(AtomicUsize);
        impl TokenRefresher for Refresher {
            fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
                let number = self.0.fetch_add(1, Ordering::SeqCst);
                Ok(TokenGrant {
                    access_token: if number == 0 { "expired" } else { "fresh" }.into(),
                    expires_in: std::time::Duration::from_secs(3600),
                    refresh_token: None,
                })
            }
        }

        let server = Server::http("127.0.0.1:0").unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let worker = thread::spawn(move || {
            let expired = server.recv().unwrap();
            assert_eq!(
                expired
                    .headers()
                    .iter()
                    .find(|header| header.field.equiv("authorization"))
                    .unwrap()
                    .value
                    .as_str(),
                "Bearer expired"
            );
            expired
                .respond(Response::from_string("{}").with_status_code(401))
                .unwrap();
            let fresh = server.recv().unwrap();
            assert_eq!(
                fresh
                    .headers()
                    .iter()
                    .find(|header| header.field.equiv("authorization"))
                    .unwrap()
                    .value
                    .as_str(),
                "Bearer fresh"
            );
            fresh.respond(Response::from_string(
                r#"{"items":[{"id":"auth-recovered","etag":"v1","summary":"Recovered","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}],"nextSyncToken":"auth-cursor"}"#,
            )).unwrap();
        });
        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, _) = add_google_calendar(
            &database,
            "subject-auth",
            "auth@example.com",
            "calendar-auth",
        );
        let api = crate::providers::google::GoogleApi::with_base_url(
            &format!("http://{address}/calendar/v3/"),
            false,
        )
        .unwrap();
        let refresher = Arc::new(Refresher(AtomicUsize::new(0)));
        let tokens = Arc::new(GoogleTokenManager::new(
            Arc::new(Credentials),
            refresher.clone(),
        ));
        let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);
        let report = engine.sync_account(&account_id).unwrap();
        assert_eq!(report.outcome, super::SyncOutcome::Successful);
        assert_eq!(refresher.0.load(Ordering::SeqCst), 2);
        assert_eq!(
            database
                .with(crate::events::repository::list)
                .unwrap()
                .len(),
            1
        );
        worker.join().unwrap();
    }

    #[test]
    fn temporarily_unavailable_credentials_are_recoverable_not_revoked() {
        use crate::accounts::{
            credentials::{CredentialError, CredentialStore},
            token::{GoogleTokenManager, TokenFailure, TokenGrant, TokenRefresher},
        };

        struct Credentials;
        impl CredentialStore for Credentials {
            fn get(&self, _: &str) -> Result<String, CredentialError> {
                Err(CredentialError::Unavailable)
            }
            fn save(&self, _: &str, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
            fn remove(&self, _: &str) -> Result<(), CredentialError> {
                Ok(())
            }
        }
        struct Refresher;
        impl TokenRefresher for Refresher {
            fn refresh(&self, _: &str) -> Result<TokenGrant, TokenFailure> {
                panic!("the unavailable credential store must not be refreshed")
            }
        }

        let temp = TempDatabase::new();
        let database = Arc::new(crate::database::Database::new(temp.path()));
        let (account_id, _) = add_google_calendar(
            &database,
            "subject-transient-auth",
            "transient@example.com",
            "calendar-transient-auth",
        );
        let api = crate::providers::google::GoogleApi::new().unwrap();
        let tokens = Arc::new(GoogleTokenManager::new(
            Arc::new(Credentials),
            Arc::new(Refresher),
        ));
        let engine = SyncEngine::with_api_and_tokens(database.clone(), api, tokens);

        let report = engine.sync_account(&account_id).unwrap();

        assert_eq!(report.outcome, super::SyncOutcome::Failed);
        assert!(report.sqlite_committed);
        assert_eq!(
            report.statuses[0].error.as_deref(),
            Some("provider_unavailable")
        );
        let status: String = database
            .with(|connection| {
                connection
                    .query_row(
                        "SELECT status FROM accounts WHERE id = ?1",
                        [&account_id],
                        |row| row.get(0),
                    )
                    .map_err(Into::into)
            })
            .unwrap();
        assert_eq!(status, "connected");
    }

    #[test]
    fn conflict_revalidation_requires_the_inspected_remote_etag() {
        let record = super::super::conflicts::ConflictRecord {
            id: "conflict".to_owned(),
            account_id: "account".to_owned(),
            calendar_id: "calendar".to_owned(),
            event_id: "event".to_owned(),
            revision: "revision".to_owned(),
            event_updated_at: "updated".to_owned(),
            remote_etag: Some("etag-1".to_owned()),
            local_value: "{}".to_owned(),
            remote_value: Some(
                r#"{"id":"remote","etag":"etag-1","status":"confirmed"}"#.to_owned(),
            ),
            provider_calendar_id: "provider-calendar".to_owned(),
            provider: "google".to_owned(),
            access_level: "writer".to_owned(),
            account_status: "connected".to_owned(),
            provider_event_id: Some("remote".to_owned()),
            outbox_id: None,
            resolution_status: "open".to_owned(),
        };
        let current = crate::sync::repository::RemoteEvent {
            provider_event_id: "remote".to_owned(),
            etag: Some("etag-2".to_owned()),
            payload: String::new(),
            recurrence: None,
            content: None,
            deleted: false,
            created_at: None,
            updated_at: None,
        };
        assert!(!super::remote_matches(&record, Some(&current)).unwrap());
        let unchanged = crate::sync::repository::RemoteEvent {
            etag: record.remote_etag.clone(),
            ..current
        };
        assert!(super::remote_matches(&record, Some(&unchanged)).unwrap());
        assert!(!super::remote_matches(&record, None).unwrap());
    }
}
