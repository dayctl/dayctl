use std::sync::{Arc, atomic::Ordering};

use rusqlite::Connection;
use serde::Serialize;
use tauri::State;

use super::{AuthState, repository};
use crate::commands::app_info::IpcError;
use crate::database::{Database, Error, Result};
#[cfg(target_os = "macos")]
use crate::providers::{
    ProviderError, ProviderErrorKind, ProviderId, SyncReason,
    caldav::{CalDavTransport, DiscoveryError, discover},
};

type Store<'a> = State<'a, Arc<Database>>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleSetupStatus {
    configured: bool,
    message: &'static str,
}

#[tauri::command]
pub async fn list_accounts(
    database: Store<'_>,
) -> std::result::Result<Vec<repository::Account>, IpcError> {
    run(database, repository::list).await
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
            let identity = super::google::authorize(&auth.cancelled, None)
                .map_err(|message| ipc("GOOGLE_AUTH_FAILED", message))?;
            let account = sync
                .with_activity(|| {
                    super::google::save_refresh_token(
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
                    let calendars = sync
                        .discover_calendars_with_credential(
                            &account.id,
                            identity.access_token.secret(),
                        )
                        .map_err(Into::<IpcError>::into)?
                        .into_iter()
                        .map(|calendar| crate::calendars::model::ExternalCalendar {
                            provider_calendar_id: calendar.provider_calendar_id,
                            name: calendar.name,
                            access_level: calendar.access_level,
                            color: calendar.color,
                        })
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
            Ok(account)
        })
        .await
        .map_err(|_| IpcError {
            code: "GOOGLE_AUTH_FAILED".to_owned(),
            message: "Google authorization failed. Try again.".to_owned(),
            detail: None,
        })
        .and_then(|value| value)?;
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
pub async fn connect_caldav(
    database: Store<'_>,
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
                    if super::caldav::save(&account.id, authority, username, &password).is_err() {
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

#[tauri::command]
pub async fn reconnect_google(
    database: Store<'_>,
    auth: State<'_, Arc<AuthState>>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    account_id: String,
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
            let expected = database.with(move |connection| repository::reconnect_subject(connection, &lookup_id))?;
            let identity = super::google::authorize(&auth.cancelled, Some(&expected))
                .map_err(|message| ipc("GOOGLE_AUTH_FAILED", message))?;
            let (account, token) = sync.with_exclusive_activity(|| {
                let id = account_id.clone();
                let expected_subject = expected.clone();
                let latest_subject = database.with(move |connection| {
                    repository::reconnect_subject(connection, &id)
                })?;
                if latest_subject != expected {
                    return Err(ipc(
                        "ACCOUNT_CHANGED",
                        "This account changed during authorization. Try again.",
                    ));
                }
                super::google::save_refresh_token(
                    &identity.subject,
                    identity.refresh_token.as_ref().map(|token| token.secret().as_str()),
                ).map_err(|message| ipc("KEYCHAIN_FAILED", message))?;
                let email = identity.email;
                let name = identity.name;
                let id = account_id.clone();
                let account = database.with(move |connection| {
                    let updated = connection.execute(
                        "UPDATE accounts SET email = ?2, display_name = ?3, status = 'connected', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND provider_subject = ?4",
                        rusqlite::params![id, email, name, expected_subject],
                    )?;
                    if updated == 0 { return Err(crate::database::Error::NotFound); }
                    repository::list(connection)?.into_iter().find(|account| account.id == id).ok_or(crate::database::Error::NotFound)
                })?;
                Ok::<_, IpcError>((account, identity.access_token.secret().clone()))
            })??;
            let _ = sync.sync_account_with_credential(&account.id, &token);
            Ok(account)
        }).await.map_err(|_| IpcError {
            code: "GOOGLE_AUTH_FAILED".to_owned(),
            message: "Google authorization failed. Try again.".to_owned(),
            detail: None,
        }).and_then(|value| value)?;
        Ok(result)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, auth, sync, account_id);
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

#[tauri::command]
pub async fn disconnect_account(
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    id: String,
) -> std::result::Result<bool, IpcError> {
    let sync = Arc::clone(&sync);
    let (revoked, has_calendars) = sync.disconnect_account(&id).map_err(IpcError::from)?;
    if has_calendars {
        sync.notify_calendar_data_changed();
    }
    Ok(revoked)
}

struct AuthFinish<'a>(&'a AuthState);
impl Drop for AuthFinish<'_> {
    fn drop(&mut self) {
        self.0.finish();
    }
}

async fn run<T: Send + 'static>(
    database: Store<'_>,
    operation: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
) -> std::result::Result<T, IpcError> {
    let database = Arc::clone(&database);
    tauri::async_runtime::spawn_blocking(move || database.with(operation))
        .await
        .map_err(|_| Error::Storage)
        .and_then(|result| result)
        .map_err(Into::into)
}

fn ipc(code: &str, message: &str) -> IpcError {
    IpcError {
        code: code.to_owned(),
        message: message.to_owned(),
        detail: None,
    }
}
