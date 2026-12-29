use std::sync::Arc;

use tauri::State;

use super::model::{CompletedCursor, TaskChange, TaskPage};
use super::{reading, saving};
use crate::calendars::commands::{Store, run, run_mutation};
use crate::commands::app_info::IpcError;
use crate::database::Error;
use crate::events::range_request::RangeRequest;
use crate::sync::SyncScheduler;

type Answer<T> = Result<T, IpcError>;

#[tauri::command]
pub async fn list_tasks(database: Store<'_>) -> Answer<TaskPage> {
    run(database, reading::open).await
}

#[tauri::command]
pub async fn list_completed_tasks(
    database: Store<'_>,
    query: Option<String>,
    before: Option<CompletedCursor>,
) -> Answer<TaskPage> {
    run(database, move |connection| {
        reading::completed(connection, query.as_deref(), before.as_ref())
    })
    .await
}

#[tauri::command]
pub async fn list_task_range(database: Store<'_>, range: RangeRequest) -> Answer<TaskPage> {
    run(database, move |connection| {
        reading::range(connection, &range)
    })
    .await
}

#[tauri::command]
pub async fn change_tasks(
    database: Store<'_>,
    scheduler: State<'_, Arc<SyncScheduler>>,
    change: TaskChange,
) -> Answer<()> {
    run_mutation(database, Arc::clone(&scheduler), move |connection| {
        saving::change(connection, &change)
    })
    .await
}

#[tauri::command]
pub async fn rename_task_tag(
    database: Store<'_>,
    scheduler: State<'_, Arc<SyncScheduler>>,
    from: String,
    to: Option<String>,
) -> Answer<()> {
    run_mutation(database, Arc::clone(&scheduler), move |connection| {
        saving::rename_tag(connection, &from, to.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn open_task_link(database: Store<'_>, task_id: String, url: String) -> Answer<()> {
    let link = url.clone();
    let known = run(database, move |connection| {
        reading::has_link(connection, &task_id, &link)
    })
    .await?;
    if !known {
        return Err(Error::TaskNotFound.into());
    }
    crate::commands::project_links::open_link(&url)
}
