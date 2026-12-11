use std::sync::Arc;

use tauri::State;

use super::{
    SyncScheduler,
    conflicts::{ConflictDetails, ConflictResolution},
    engine::{ConflictResolutionResult, SyncReport, SyncStatus},
};
use crate::commands::app_info::IpcError;
use crate::database::Error;

#[tauri::command]
pub fn list_calendar_providers(
    scheduler: State<'_, Arc<SyncScheduler>>,
) -> Vec<crate::providers::ProviderInfo> {
    scheduler.provider_info()
}

#[tauri::command]
pub async fn synchronize_account(
    scheduler: State<'_, Arc<SyncScheduler>>,
    account_id: String,
) -> Result<SyncReport, IpcError> {
    if account_id.is_empty() || account_id.len() > 64 {
        return Err(IpcError::from(Error::Invalid(
            "Invalid account identifier.",
        )));
    }
    let scheduler = Arc::clone(&scheduler);
    let report = tauri::async_runtime::spawn_blocking(move || scheduler.sync_account(&account_id))
        .await
        .map_err(|_| IpcError::from(Error::Storage))?
        .map_err(IpcError::from)?;
    Ok(report)
}

#[tauri::command]
pub async fn get_account_sync_status(
    scheduler: State<'_, Arc<SyncScheduler>>,
    account_id: String,
) -> Result<Vec<SyncStatus>, IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || scheduler.account_status(&account_id))
        .await
        .map_err(|_| IpcError::from(Error::Storage))?
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn list_sync_conflicts(
    scheduler: State<'_, Arc<SyncScheduler>>,
    account_id: Option<String>,
) -> Result<Vec<ConflictDetails>, IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || scheduler.list_conflicts(account_id.as_deref()))
        .await
        .map_err(|_| IpcError::from(Error::Storage))?
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn get_sync_conflict(
    scheduler: State<'_, Arc<SyncScheduler>>,
    conflict_id: String,
) -> Result<ConflictDetails, IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || scheduler.conflict(&conflict_id))
        .await
        .map_err(|_| IpcError::from(Error::Storage))?
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn resolve_sync_conflict(
    scheduler: State<'_, Arc<SyncScheduler>>,
    conflict_id: String,
    revision: String,
    resolution: ConflictResolution,
) -> Result<ConflictResolutionResult, IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || {
        scheduler.resolve_conflict(&conflict_id, &revision, resolution)
    })
    .await
    .map_err(|_| IpcError::from(Error::Storage))?
    .map_err(IpcError::from)
}

#[tauri::command]
pub async fn begin_update_install(
    scheduler: State<'_, Arc<SyncScheduler>>,
) -> Result<(), IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || scheduler.begin_install())
        .await
        .map_err(|_| IpcError::from(Error::Storage))??;
    Ok(())
}

#[tauri::command]
pub fn finish_update_install(scheduler: State<'_, Arc<SyncScheduler>>) {
    scheduler.finish_install();
}
