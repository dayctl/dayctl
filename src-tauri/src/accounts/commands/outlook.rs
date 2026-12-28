use std::sync::Arc;

use tauri::State;

use super::common::{Store, ipc};
use crate::accounts::{AuthState, repository};
use crate::commands::app_info::IpcError;

#[tauri::command]
pub async fn connect_outlook(
    database: Store<'_>,
    auth: State<'_, Arc<AuthState>>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    account_id: Option<String>,
) -> std::result::Result<repository::Account, IpcError> {
    #[cfg(target_os = "macos")]
    {
        if account_id
            .as_ref()
            .is_some_and(|id| id.is_empty() || id.len() > 64)
        {
            return Err(ipc("INVALID_ACCOUNT", "Invalid account identifier."));
        }
        if !auth.begin() {
            return Err(ipc("AUTH_IN_PROGRESS", "Sign-in is already in progress."));
        }
        let database = Arc::clone(&database);
        let auth = Arc::clone(&auth);
        let sync = Arc::clone(&sync);
        tauri::async_runtime::spawn_blocking(move || {
            let _guard = super::common::AuthFinish(auth.as_ref());
            connect(&database, &auth, &sync, account_id.as_deref())
        })
        .await
        .map_err(|_| ipc("OUTLOOK_AUTH_FAILED", "Sign-in failed. Try again."))?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, auth, sync, account_id);
        Err(ipc(
            "UNSUPPORTED_PLATFORM",
            "Outlook is supported on macOS only.",
        ))
    }
}

#[cfg(target_os = "macos")]
fn connect(
    database: &crate::database::Database,
    auth: &AuthState,
    sync: &Arc<crate::sync::SyncScheduler>,
    account_id: Option<&str>,
) -> std::result::Result<repository::Account, IpcError> {
    use crate::accounts::microsoft;
    use crate::providers::{ProviderId, outlook};

    let expected = account_id
        .map(|id| {
            database.with(|connection| {
                repository::reconnect_subject(connection, ProviderId::Outlook, id)
            })
        })
        .transpose()?;
    let identity = microsoft::authorize(&auth.cancelled, expected.as_deref())
        .map_err(|message| ipc("OUTLOOK_AUTH_FAILED", message))?;
    let account = sync
        .with_exclusive_activity(|| {
            if let Some(id) = account_id {
                database.with(|connection| {
                    repository::reconnect_subject(connection, ProviderId::Outlook, id)
                })?;
            }
            let account = database.with(|connection| {
                repository::upsert(
                    connection,
                    ProviderId::Outlook,
                    "",
                    &identity.subject,
                    &identity.email,
                    identity.name.as_deref(),
                )
            })?;
            let credential = outlook::identity(&account.id, &identity.subject);
            if let Err(message) = microsoft::save(&credential, &identity.refresh_token) {
                database.with(|connection| {
                    repository::update_status(connection, &account.id, "revoked")
                })?;
                return Err(ipc("KEYCHAIN_FAILED", message));
            }
            Ok::<_, IpcError>(account)
        })
        .map_err(Into::<IpcError>::into)??;
    let _ = sync.sync_account_with_credential(&account.id, &identity.access_token);
    sync.notify_calendar_data_changed();
    Ok(account)
}
