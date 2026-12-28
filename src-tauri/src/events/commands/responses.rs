use super::super::invitations;
use super::super::repository;
use super::{Store, run, schedule_sync};
use crate::commands::app_info::IpcError;
use crate::database::Error;
use crate::sync::SyncScheduler;
use std::sync::Arc;
use tauri::State;

#[tauri::command]
pub async fn get_invitation(
    database: Store<'_>,
    event_id: String,
) -> std::result::Result<Option<invitations::Invitation>, IpcError> {
    run(database, move |connection| {
        invitations::get(connection, &event_id)
    })
    .await
}

#[tauri::command]
pub async fn respond_to_invitation(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    event_id: String,
    response: crate::providers::InvitationResponse,
    notify: bool,
    whole_series: bool,
) -> std::result::Result<invitations::Invitation, IpcError> {
    let (invitation, calendar_id) = run(database, move |connection| {
        let invitation =
            invitations::respond(connection, &event_id, response, notify, whole_series)?;
        Ok((
            invitation,
            repository::calendar_id_for_event(connection, &event_id)?,
        ))
    })
    .await?;
    schedule_sync(sync, calendar_id);
    Ok(invitation)
}

#[tauri::command]
pub async fn withdraw_invitation_response(
    database: Store<'_>,
    event_id: String,
) -> std::result::Result<(), IpcError> {
    run(database, move |connection| {
        invitations::withdraw(connection, &event_id)
    })
    .await
}

#[tauri::command]
pub async fn open_event_meeting(
    database: Store<'_>,
    event_id: String,
) -> std::result::Result<(), IpcError> {
    let url = run(database, move |connection| {
        invitations::get(connection, &event_id)?
            .and_then(|invitation| invitation.meeting_url)
            .ok_or(Error::NotFound)
    })
    .await?;
    crate::commands::project_links::open_link(&url)
}
