use std::sync::{Arc, atomic::Ordering};

use serde::Serialize;
use tauri::State;

use super::common::{AuthFinish, Store, ipc};
use crate::accounts::{AuthState, repository};
use crate::commands::app_info::IpcError;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleSetupStatus {
    pub(super) configured: bool,
    message: &'static str,
}

#[tauri::command]
pub fn google_setup_status() -> GoogleSetupStatus {
    #[cfg(target_os = "macos")]
    if option_env!("GOOGLE_OAUTH_CLIENT_ID").is_some_and(|value| !value.trim().is_empty()) {
        return GoogleSetupStatus {
            configured: true,
            message: "Google Calendar is ready to connect.",
        };
    }
    GoogleSetupStatus {
        configured: false,
        message: "Google Calendar is unavailable in this build. Configure a Google Desktop OAuth client to enable account connection.",
    }
}

#[tauri::command]
pub async fn connect_google(
    database: Store<'_>,
    auth: State<'_, Arc<AuthState>>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
) -> std::result::Result<repository::Account, IpcError> {
    #[cfg(target_os = "macos")]
    {
        if !google_setup_status().configured {
            return Err(ipc(
                "GOOGLE_NOT_CONFIGURED",
                "Google Calendar is not configured in this build.",
            ));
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
            let identity = crate::accounts::google::authorize(&auth.cancelled, None, false)
                .map_err(|message| ipc("GOOGLE_AUTH_FAILED", message))?;
            let account = sync
                .with_activity(|| {
                    crate::accounts::google::save_refresh_token(
                        &identity.subject,
                        identity
                            .refresh_token
                            .as_ref()
                            .map(|token| token.secret().as_str()),
                    )
                    .map_err(|message| ipc("KEYCHAIN_FAILED", message))?;
                    let account = database
                        .with(|connection| {
                            repository::upsert_google(
                                connection,
                                &identity.subject,
                                &identity.email,
                                identity.name.as_deref(),
                            )
                        })
                        .map_err(Into::<IpcError>::into)?;
                    database
                        .with(|connection| {
                            repository::set_manages_calendars(
                                connection,
                                &account.id,
                                identity.manages_calendars,
                            )
                        })
                        .map_err(Into::<IpcError>::into)?;
                    let calendars = sync
                        .discover_calendars_with_credential(
                            &account.id,
                            identity.access_token.secret(),
                        )
                        .map_err(Into::<IpcError>::into)?
                        .into_iter()
                        .map(crate::calendars::repository::discovered)
                        .collect();
                    let calendar_account_id = account.id.clone();
                    database
                        .with(move |connection| {
                            crate::calendars::repository::sync_external(
                                connection,
                                &calendar_account_id,
                                calendars,
                            )
                        })
                        .map_err(Into::<IpcError>::into)?;
                    Ok::<_, IpcError>(account)
                })
                .map_err(Into::<IpcError>::into)??;
            let account_id = account.id.clone();
            let token = identity.access_token.secret().clone();
            let _ = sync.sync_account_with_credential(&account_id, &token);
            sync.notify_calendar_data_changed();
            Ok::<_, IpcError>(account)
        })
        .await
        .map_err(|_| {
            ipc(
                "GOOGLE_AUTH_FAILED",
                "Google authorization failed. Try again.",
            )
        })??;
        Ok(result)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, auth, sync);
        Err(ipc(
            "UNSUPPORTED_PLATFORM",
            "Google Calendar is supported on macOS only.",
        ))
    }
}

#[tauri::command]
pub fn cancel_google_authorization(auth: State<'_, Arc<AuthState>>) {
    auth.cancelled.store(true, Ordering::SeqCst);
}
