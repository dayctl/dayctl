use super::super::commands::{Store, run, run_mutation};
use super::{
    CalendarGroup, CalendarGroupUpdate, assign, create, delete, list, place, reorder, update,
};
use crate::commands::app_info::IpcError;
use crate::database::Result;
use crate::sync::SyncScheduler;
use rusqlite::Connection;
use std::sync::Arc;
use tauri::State;

pub(super) type Scheduler<'a> = State<'a, Arc<SyncScheduler>>;

pub(super) type Answer<T> = std::result::Result<T, IpcError>;

pub(super) async fn change<T: Send + 'static>(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    operation: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
) -> Answer<T> {
    let value = run_mutation(database, Arc::clone(&scheduler), operation).await?;
    scheduler.notify_calendar_data_changed();
    Ok(value)
}

#[tauri::command]
pub async fn list_calendar_groups(database: Store<'_>) -> Answer<Vec<CalendarGroup>> {
    run(database, list).await
}

#[tauri::command]
pub async fn create_calendar_group(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    name: String,
) -> Answer<CalendarGroup> {
    change(database, scheduler, move |connection| {
        create(connection, &name)
    })
    .await
}

#[tauri::command]
pub async fn update_calendar_group(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    update: CalendarGroupUpdate,
) -> Answer<()> {
    change(database, scheduler, move |connection| {
        self::update(connection, update)
    })
    .await
}

#[tauri::command]
pub async fn reorder_calendar_groups(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    ids: Vec<String>,
) -> Answer<()> {
    change(database, scheduler, move |connection| {
        reorder(connection, &ids)
    })
    .await
}

#[tauri::command]
pub async fn delete_calendar_group(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    id: String,
) -> Answer<()> {
    change(database, scheduler, move |connection| {
        delete(connection, &id)
    })
    .await
}

#[tauri::command]
pub async fn assign_calendar_group(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    calendar_id: String,
    group_id: Option<String>,
) -> Answer<()> {
    change(database, scheduler, move |connection| {
        assign(connection, &calendar_id, group_id.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn place_calendar(
    database: Store<'_>,
    scheduler: Scheduler<'_>,
    calendar_id: String,
    group_id: Option<String>,
    order: Vec<String>,
) -> Answer<()> {
    change(database, scheduler, move |connection| {
        place(connection, &calendar_id, group_id.as_deref(), &order)
    })
    .await
}
