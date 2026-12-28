use std::sync::Arc;

use rusqlite::Connection;
use tauri::State;

use super::model::{Calendar, CalendarUpdate, NewLocalCalendar};
use super::repository;
use crate::commands::app_info::IpcError;
use crate::database::{Database, Error, Result};

pub(crate) type Store<'a> = State<'a, Arc<Database>>;

#[tauri::command]
pub async fn list_calendars(database: Store<'_>) -> std::result::Result<Vec<Calendar>, IpcError> {
    let result = run(database, repository::list).await;
    if let Err(error) = &result {
        eprintln!("[dayctl] list_calendars failed ({})", error.code);
    }
    result
}

#[tauri::command]
pub async fn create_local_calendar(
    database: Store<'_>,
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    input: NewLocalCalendar,
) -> std::result::Result<Calendar, IpcError> {
    let calendar = run_mutation(database, Arc::clone(&scheduler), move |connection| {
        repository::create_local(connection, input)
    })
    .await?;
    scheduler.notify_calendar_data_changed();
    Ok(calendar)
}

#[tauri::command]
pub async fn delete_local_calendar(
    database: Store<'_>,
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    id: String,
) -> std::result::Result<(), IpcError> {
    if id.is_empty() || id.len() > 64 {
        return Err(IpcError::from(Error::Invalid(
            "Invalid calendar identifier.",
        )));
    }
    run_mutation(database, Arc::clone(&scheduler), move |connection| {
        repository::delete_local(connection, &id)
    })
    .await?;
    scheduler.notify_calendar_data_changed();
    Ok(())
}

#[tauri::command]
pub async fn update_local_calendar(
    database: Store<'_>,
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    update: CalendarUpdate,
) -> std::result::Result<Calendar, IpcError> {
    let calendar = run_mutation(database, Arc::clone(&scheduler), move |connection| {
        repository::update_local(connection, update)
    })
    .await?;
    scheduler.notify_calendar_data_changed();
    Ok(calendar)
}

#[tauri::command]
pub async fn update_calendar_presentation(
    database: Store<'_>,
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    update: CalendarUpdate,
) -> std::result::Result<Calendar, IpcError> {
    let renamed = update.name.is_some();
    let calendar = run_mutation(database, Arc::clone(&scheduler), move |connection| {
        repository::update_presentation(connection, update)
    })
    .await?;
    scheduler.notify_calendar_data_changed();
    if renamed {
        scheduler.schedule_all();
    }
    Ok(calendar)
}

#[tauri::command]
pub async fn discard_inaccessible_calendar(
    database: Store<'_>,
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    id: String,
) -> std::result::Result<(), IpcError> {
    run_mutation(database, Arc::clone(&scheduler), move |connection| {
        repository::discard_inaccessible(connection, &id)
    })
    .await?;
    scheduler.notify_calendar_data_changed();
    Ok(())
}

#[tauri::command]
pub async fn calendar_access(
    scheduler: State<'_, Arc<crate::sync::SyncScheduler>>,
    id: String,
    change: Option<crate::providers::AccessChange>,
) -> std::result::Result<Vec<crate::providers::AccessRule>, IpcError> {
    let scheduler = Arc::clone(&scheduler);
    tauri::async_runtime::spawn_blocking(move || scheduler.calendar_access(&id, change.as_ref()))
        .await
        .map_err(|_| Error::Storage)
        .and_then(|result| result)
        .map_err(IpcError::from)
}

pub(crate) async fn run<T: Send + 'static>(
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

pub(crate) async fn run_mutation<T: Send + 'static>(
    database: Store<'_>,
    scheduler: Arc<crate::sync::SyncScheduler>,
    operation: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
) -> std::result::Result<T, IpcError> {
    let database = Arc::clone(&database);
    tauri::async_runtime::spawn_blocking(move || {
        scheduler.with_mutation(|| database.with(operation))
    })
    .await
    .map_err(|_| Error::Storage)
    .and_then(|result| result)
    .map_err(IpcError::from)
}
