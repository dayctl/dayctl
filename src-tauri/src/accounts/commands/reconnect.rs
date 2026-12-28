use std::sync::Arc;

use tauri::State;

use super::common::{AuthFinish, Store, ipc};
use super::google::google_setup_status;
use crate::accounts::{AuthState, repository};
use crate::commands::app_info::IpcError;
use crate::providers::ProviderId;

#[tauri::command]
pub async fn reconnect_google(
    database: Store<'_>,
    auth: State<'_, Arc<AuthState>>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    account_id: String,
    manage_calendars: bool,
) -> std::result::Result<repository::Account, IpcError> {
    #[cfg(target_os = "macos")]
    {
        if !google_setup_status().configured {
            return Err(ipc(
                "GOOGLE_NOT_CONFIGURED",
                "Google Calendar is not configured in this build.",
            ));
        }
        if account_id.is_empty() || account_id.len() > 64 {
            return Err(ipc("INVALID_ACCOUNT", "Invalid account identifier."));
        }
        if !auth.begin() {
            return Err(ipc(
                "AUTH_IN_PROGRESS",
                "Google authorization is already in progress.",
            ));
        }
        let database = Arc::clone(&database);
        let auth = Arc::clone(&auth);
        let sync = Arc::clone(&sync);
        let result = tauri::async_runtime::spawn_blocking(move || {
            let _guard = AuthFinish(auth.as_ref());
            let lookup_id = account_id.clone();
            let (expected, managed) = database.with(move |connection| {
                Ok((
                    repository::reconnect_subject(connection, ProviderId::Google, &lookup_id)?,
                    repository::manages_calendars(connection, &lookup_id)?,
                ))
            })?;
            let identity = crate::accounts::google::authorize(
                &auth.cancelled,
                Some(&expected),
                manage_calendars || managed,
            )
            .map_err(|message| ipc("GOOGLE_AUTH_FAILED", message))?;
            let (account, token) = sync.with_exclusive_activity(|| {
                let id = account_id.clone();
                let expected_subject = expected.clone();
                let latest_subject = database.with(move |connection| {
                    repository::reconnect_subject(connection, ProviderId::Google, &id)
                })?;
                if latest_subject != expected {
                    return Err(ipc(
                        "ACCOUNT_CHANGED",
                        "This account changed during authorization. Try again.",
                    ));
                }
                crate::accounts::google::save_refresh_token(
                    &identity.subject,
                    identity
                        .refresh_token
                        .as_ref()
                        .map(|token| token.secret().as_str()),
                )
                .map_err(|message| ipc("KEYCHAIN_FAILED", message))?;
                let email = identity.email;
                let name = identity.name;
                let id = account_id.clone();
                let manages = identity.manages_calendars;
                let account = database.with(move |connection| {
                    let updated = connection.execute(
                        "UPDATE accounts SET email = ?2, display_name = ?3, status = 'connected', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND provider_subject = ?4",
                        rusqlite::params![id, email, name, expected_subject],
                    )?;
                    if updated == 0 {
                        return Err(crate::database::Error::NotFound);
                    }
                    repository::set_manages_calendars(connection, &id, manages)?;
                    repository::list(connection)?
                        .into_iter()
                        .find(|account| account.id == id)
                        .ok_or(crate::database::Error::NotFound)
                })?;
                Ok::<_, IpcError>((account, identity.access_token.secret().clone()))
            })??;
            let _ = sync.sync_account_with_credential(&account.id, &token);
            Ok::<_, IpcError>(account)
        })
        .await
        .map_err(|_| ipc("GOOGLE_AUTH_FAILED", "Google authorization failed. Try again."))??;
        Ok(result)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, auth, sync, account_id, manage_calendars);
        Err(ipc(
            "UNSUPPORTED_PLATFORM",
            "Google Calendar is supported on macOS only.",
        ))
    }
}
