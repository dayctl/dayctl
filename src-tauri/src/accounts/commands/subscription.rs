use std::sync::Arc;

use tauri::State;

use super::common::ipc;
use crate::accounts::repository;
use crate::commands::app_info::IpcError;
#[cfg(target_os = "macos")]
use crate::{
    calendars::model::{AccessLevel, ExternalCalendar, RenameScope},
    providers::{
        ProviderAccountIdentity, ProviderError, ProviderErrorKind, ProviderId, SyncReason,
        ics::{IcsProvider, Subscription},
    },
};

#[tauri::command]
pub async fn subscribe_calendar(
    database: super::common::Store<'_>,
    sync: State<'_, Arc<crate::sync::SyncScheduler>>,
    url: String,
    allow_private: bool,
) -> std::result::Result<repository::Account, IpcError> {
    #[cfg(target_os = "macos")]
    {
        let database = Arc::clone(&database);
        let sync = Arc::clone(&sync);
        tauri::async_runtime::spawn_blocking(move || {
            let subscription = Subscription::new(&url, allow_private).map_err(failed)?;
            let host = subscription.host();
            let name = IcsProvider::default()
                .preview(&subscription)
                .map_err(failed)?
                .unwrap_or_else(|| host.chars().take(200).collect());
            let (subject, secret) = (
                subscription.subject(),
                subscription.secret().map_err(failed)?,
            );
            let account = sync
                .with_activity(|| {
                    let account = database.with(|connection| {
                        repository::upsert(
                            connection,
                            ProviderId::Ics,
                            "",
                            &subject,
                            &host,
                            Some(&name),
                        )
                    })?;
                    let identity = ProviderAccountIdentity {
                        account_id: account.id.clone(),
                        provider: ProviderId::Ics,
                        subject,
                        authority: None,
                    };
                    if crate::accounts::subscription::save(&identity, &secret).is_err() {
                        database.with(|connection| {
                            repository::update_status(connection, &account.id, "revoked")
                        })?;
                        return Err(ipc("KEYCHAIN_FAILED", "The address could not be saved."));
                    }
                    database.with(|connection| {
                        let subscribed: bool = connection.query_row(
                            "SELECT EXISTS(SELECT 1 FROM calendars WHERE account_id = ?1)",
                            [&account.id],
                            |row| row.get(0),
                        )?;
                        if subscribed {
                            return Ok(());
                        }
                        crate::calendars::repository::sync_external(
                            connection,
                            &account.id,
                            vec![ExternalCalendar {
                                provider_calendar_id: "feed".to_owned(),
                                name,
                                access_level: AccessLevel::Reader,
                                color: None,
                                rename_scope: Some(RenameScope::Personal),
                            }],
                        )
                    })?;
                    Ok::<_, IpcError>(account)
                })
                .map_err(Into::<IpcError>::into)??;
            let _ = sync.sync_account_with_credential(&account.id, &secret);
            sync.notify_calendar_data_changed();
            Ok(account)
        })
        .await
        .map_err(|_| ipc("SUBSCRIPTION_FAILED", "The calendar could not be added."))?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (database, sync, url, allow_private);
        Err(ipc(
            "UNSUPPORTED_PLATFORM",
            "Calendar subscriptions are supported on macOS only.",
        ))
    }
}

#[cfg(target_os = "macos")]
fn failed(error: ProviderError) -> IpcError {
    let message = match (error.kind, error.reason) {
        (_, SyncReason::PrivateAddress) => {
            return ipc(
                "SUBSCRIPTION_PRIVATE_NETWORK",
                "This address is on a private network.",
            );
        }
        (_, SyncReason::ForbiddenAddress) => {
            "This address points to this Mac or a reserved network and cannot be used."
        }
        (_, SyncReason::InvalidHttpRequest) => {
            "Enter a calendar address that starts with https:// or webcal://."
        }
        (_, SyncReason::InvalidFeed) => "This address does not return a calendar.",
        (_, SyncReason::ResponseTooLarge) => "This calendar is too large to add.",
        (ProviderErrorKind::Permission, _) => "The server refused access to this calendar.",
        (ProviderErrorKind::MissingResource, _) => "No calendar was found at this address.",
        _ => "The calendar server could not be reached. Try again.",
    };
    ipc("SUBSCRIPTION_FAILED", message)
}
