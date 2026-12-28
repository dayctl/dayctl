use super::super::reminder_edits;
use super::super::series_edit_request::{self, DeleteRequest, UpdateRequest};
use super::super::series_mutation::Outcome;
use super::super::series_request::{CreatedSeries, SeriesRequest};
use super::{Store, run_mutation, schedule_sync};
use crate::commands::app_info::IpcError;
use crate::sync::SyncScheduler;
use std::sync::Arc;
use tauri::{State, Window};

#[tauri::command]
pub async fn create_event_series(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    request: SeriesRequest,
    reminders: Option<Vec<i32>>,
) -> std::result::Result<CreatedSeries, IpcError> {
    let scheduler = Arc::clone(&sync);
    run_mutation(database, scheduler, window, move |connection| {
        reminder_edits::create_series(connection, &request, reminders)
    })
    .await
}

#[tauri::command]
pub async fn update_recurring_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    request: UpdateRequest,
    reminders: Option<Vec<i32>>,
    reminders_only: Option<bool>,
) -> std::result::Result<Outcome, IpcError> {
    let scheduler = Arc::clone(&sync);
    run_mutation(database, scheduler, window, move |connection| {
        reminder_edits::update_series(
            connection,
            &request,
            reminders,
            reminders_only.unwrap_or_default(),
        )
    })
    .await
}

#[tauri::command]
pub async fn delete_recurring_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    request: DeleteRequest,
) -> std::result::Result<Outcome, IpcError> {
    let scheduler = Arc::clone(&sync);
    run_mutation(database, scheduler, window, move |connection| {
        series_edit_request::delete(connection, &request)
    })
    .await
}

#[tauri::command]
pub async fn repeat_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    id: String,
    request: SeriesRequest,
    reminders: Option<Vec<i32>>,
) -> std::result::Result<CreatedSeries, IpcError> {
    let scheduler = Arc::clone(&sync);
    let series = run_mutation(database, scheduler, window, move |connection| {
        reminder_edits::repeat(connection, &id, &request, reminders)
    })
    .await?;
    schedule_sync(sync, series.calendar_id.clone());
    Ok(series)
}
