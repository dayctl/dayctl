use std::sync::Arc;

use tauri::State;

use super::common::ipc;
use crate::accounts::repository;
use crate::commands::app_info::IpcError;
#[cfg(target_os = "macos")]
use crate::providers::{
    ProviderError, ProviderErrorKind, ProviderId, SyncReason,
    caldav::{CalDavTransport, DiscoveryError, discover},
};

#[tauri::command]
pub async fn connect_caldav(
    database: super::common::Store<'_>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    url: String,
    username: String,
    password: String,
) -> std::result::Result<repository::Account, IpcError> {
    #[cfg(target_os = "macos")]
    {
        let database = Arc::clone(&database);
        let sync = Arc::clone(&sync);
        tauri::async_runtime::spawn_blocking(move || {
            let transport = CalDavTransport::new(url.trim()).map_err(caldav_error)?;
            let username = username.trim();
            let calendars = discover(&transport, username, &password).map_err(discovery_error)?;
            let authority = transport.endpoint().base().as_str();
            let account = sync
                .with_activity(|| {
                    let account = database.with(|connection| {
                        repository::upsert(
                            connection,
                            ProviderId::Caldav,
                            authority,
                            username,
                            username,
                            None,
                        )
                    })?;
                    if crate::accounts::caldav::save(&account.id, authority, username, &password)
                        .is_err()
                    {
                        database.with(|connection| {
                            repository::update_status(connection, &account.id, "revoked")
                        })?;
                        return Err(ipc("KEYCHAIN_FAILED", "The password could not be saved."));
                    }
                    let calendars = calendars
                        .into_iter()
                        .map(crate::calendars::repository::discovered)
                        .collect();
                    database.with(|connection| {
                        crate::calendars::repository::sync_external(
                            connection,
                            &account.id,
                            calendars,
                        )
                    })?;
                    Ok::<_, IpcError>(account)
                })
                .map_err(Into::<IpcError>::into)??;
            let _ = sync.sync_account_with_credential(&account.id, &password);
            sync.notify_calendar_data_changed();
            Ok(account)
        })
        .await
        .map_err(|_| ipc("CALDAV_FAILED", "The account could not be connected."))?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, sync, url, username, password);
        Err(ipc(
            "UNSUPPORTED_PLATFORM",
            "CalDAV is supported on macOS only.",
        ))
    }
}

#[cfg(target_os = "macos")]
fn discovery_error(error: DiscoveryError) -> IpcError {
    match error {
        DiscoveryError::Provider(error) => caldav_error(error),
        DiscoveryError::Untrusted(origin) => ipc(
            "CALDAV_UNTRUSTED_HOST",
            &format!(
                "This server keeps calendars at {origin}. If you trust it, connect with that address."
            ),
        ),
    }
}

#[cfg(target_os = "macos")]
fn caldav_error(error: ProviderError) -> IpcError {
    let message = match (error.kind, error.reason) {
        (ProviderErrorKind::Authentication, _) => "The server rejected the user name or password.",
        (_, SyncReason::AccountMismatch) => {
            "The server redirects to another host. Enter that server address instead."
        }
        (ProviderErrorKind::MissingResource, _) => {
            "No CalDAV calendars were found at this address."
        }
        (_, SyncReason::InvalidHttpRequest) => {
            "Enter an HTTPS server address and a user name without a colon."
        }
        _ => "The CalDAV server could not be reached or understood.",
    };
    ipc("CALDAV_FAILED", message)
}
