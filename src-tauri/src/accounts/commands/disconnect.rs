use std::sync::Arc;

use tauri::State;

use super::common::ipc;
use crate::accounts::disconnect::DisconnectRegistry;
use crate::commands::app_info::IpcError;

#[tauri::command]
pub async fn disconnect_account(
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    registry: State<'_, Arc<DisconnectRegistry>>,
    id: String,
    operation_id: String,
    discard_changes: Option<u32>,
) -> std::result::Result<bool, IpcError> {
    let operation = registry.begin(operation_id.clone(), &id).map_err(|_| {
        ipc(
            "DISCONNECT_IN_PROGRESS",
            "This account is already disconnecting.",
        )
    })?;
    let started = std::time::Instant::now();
    let sync = Arc::clone(&sync);
    let registry = Arc::clone(&registry);
    let disconnect_sync = Arc::clone(&sync);
    let result = tauri::async_runtime::spawn_blocking(move || {
        disconnect_sync.disconnect_account(&id, &operation, discard_changes)
    })
    .await
    .map_err(|_| {
        ipc(
            "DISCONNECT_FAILED",
            "The account could not be disconnected.",
        )
    })
    .and_then(|result| result.map_err(IpcError::from));
    registry.finish(&operation_id);
    crate::accounts::disconnect_diagnostics::stage(
        "ipc_dispatch",
        started,
        if result.is_ok() { "ok" } else { "failed" },
    );
    let (revoked, has_calendars) = result?;
    if has_calendars {
        sync.notify_calendar_data_changed();
    }
    Ok(revoked)
}

#[tauri::command]
pub fn cancel_disconnect_account(
    registry: State<'_, Arc<DisconnectRegistry>>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    operation_id: String,
) -> bool {
    let cancelled = registry.cancel(&operation_id);
    if cancelled {
        sync.wake_disconnect_waiters();
    }
    cancelled
}
