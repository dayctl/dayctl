use std::sync::Arc;

use rusqlite::Connection;
use tauri::{Emitter, Manager, State, Window};

use super::model::{Event, EventInput};
use super::range::{self, RangeResult};
use super::range_request::RangeRequest;
use super::reminder_edits;
use super::repository;
use super::series_edit_request::{self, DeleteRequest, UpdateRequest};
use super::series_mutation::Outcome;
use super::series_request::{CreatedSeries, SeriesRequest};
use crate::commands::app_info::IpcError;
use crate::database::{Database, Error, Result};
use crate::recurrence::Limits;
use crate::sync::SyncScheduler;

const CALENDAR_DATA_CHANGED: &str = "dayctl://calendar-data-changed";

type Store<'a> = State<'a, Arc<Database>>;

#[tauri::command]
pub async fn list_events(database: Store<'_>) -> std::result::Result<Vec<Event>, IpcError> {
    run(database, |connection| {
        range::library(connection, chrono::Utc::now().date_naive())
    })
    .await
}

#[tauri::command]
pub async fn list_event_range(
    database: Store<'_>,
    request: RangeRequest,
) -> std::result::Result<RangeResult, IpcError> {
    let limits = Limits::default();
    let window = request.window(&limits).map_err(IpcError::from)?;
    let rows = run(database, move |connection| {
        range::snapshot(connection, &window)
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || range::resolve(rows, &window, &limits))
        .await
        .map_err(|_| Error::Storage)
        .and_then(|result| result)
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn create_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    input: EventInput,
    reminders: Option<Vec<i32>>,
) -> std::result::Result<Event, IpcError> {
    let scheduler = Arc::clone(&sync);
    let event = run_mutation(database, scheduler, window, |connection| {
        reminder_edits::create(connection, input, reminders)
    })
    .await?;
    schedule_sync(sync, event.calendar_id.clone());
    Ok(event)
}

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

#[tauri::command]
pub async fn update_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    id: String,
    input: EventInput,
    reminders: Option<Vec<i32>>,
    reminders_only: Option<bool>,
) -> std::result::Result<Event, IpcError> {
    let scheduler = Arc::clone(&sync);
    let reminders_only = reminders_only.unwrap_or_default();
    let event = run_mutation(database, scheduler, window, move |connection| {
        reminder_edits::update(connection, &id, input, reminders, reminders_only)
    })
    .await?;
    if !reminders_only {
        schedule_sync(sync, event.calendar_id.clone());
    }
    Ok(event)
}

#[tauri::command]
pub async fn delete_event(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    window: Window,
    id: String,
) -> std::result::Result<(), IpcError> {
    let lookup_id = id.clone();
    let calendar_id = run(database.clone(), move |connection| {
        repository::calendar_id_for_event(connection, &lookup_id)
    })
    .await?;
    let delete_id = id.clone();
    let scheduler = Arc::clone(&sync);
    run_mutation(database, scheduler, window, move |connection| {
        repository::delete(connection, &delete_id)
    })
    .await?;
    schedule_sync(sync, calendar_id);
    Ok(())
}

async fn run_mutation<T: Send + 'static>(
    database: Store<'_>,
    scheduler: Arc<SyncScheduler>,
    window: Window,
    operation: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
) -> std::result::Result<T, IpcError> {
    let database = Arc::clone(&database);
    let result = tauri::async_runtime::spawn_blocking(move || {
        scheduler.with_mutation(|| database.with(operation))
    })
    .await
    .map_err(|_| Error::Storage)
    .and_then(|result| result)
    .map_err(IpcError::from)?;

    let _ = window
        .app_handle()
        .emit(CALENDAR_DATA_CHANGED, window.label());
    Ok(result)
}

fn schedule_sync(sync: State<'_, Arc<SyncScheduler>>, calendar_id: String) {
    sync.schedule_calendar(calendar_id);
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
        .map_err(IpcError::from)
}
