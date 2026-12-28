mod saving;
pub use saving::ExportResult;
pub(super) use saving::write;

use std::sync::Arc;

use chrono_tz::Tz;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};

use super::{Format, ImportPreview, ImportResult, ImportState, Mapping, OpenedImport};
use crate::calendars::commands::{Store, run, run_mutation};
use crate::commands::app_info::IpcError;
use crate::database::{Error, Result};
use crate::sync::SyncScheduler;

type Answer<T> = std::result::Result<T, IpcError>;

const ZONE_HEADER: &str = "x-time-zone";

fn zone(name: &str) -> Result<Tz> {
    name.parse()
        .map_err(|_| Error::Invalid("The time zone is not known."))
}

#[tauri::command]
pub async fn open_import(
    state: State<'_, Arc<ImportState>>,
    request: Request<'_>,
) -> Answer<OpenedImport> {
    let viewer = request
        .headers()
        .get(ZONE_HEADER)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("UTC");
    let viewer = zone(viewer)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(Error::Invalid("Choose the file again.").into());
    };
    if bytes.len() > crate::providers::icalendar::MAX_FEED_BYTES {
        return Err(Error::from(super::Refusal::TooLarge).into());
    }
    let bytes = bytes.clone();
    let state = Arc::clone(&state);
    tauri::async_runtime::spawn_blocking(move || super::open(&state, &bytes, viewer))
        .await
        .map_err(|_| Error::Storage)
        .and_then(|result| result)
        .map_err(IpcError::from)
}

#[tauri::command]
pub async fn preview_import(
    database: Store<'_>,
    state: State<'_, Arc<ImportState>>,
    token: String,
    calendar_id: String,
    mapping: Option<Mapping>,
    time_zone: String,
) -> Answer<ImportPreview> {
    let viewer = zone(&time_zone)?;
    let state = Arc::clone(&state);
    run(database, move |connection| {
        super::plan(
            &state,
            connection,
            &token,
            &calendar_id,
            mapping.as_ref(),
            viewer,
        )
        .map(|plan| super::preview(plan, viewer))
    })
    .await
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportRequest {
    token: String,
    calendar_id: String,
    mapping: Option<Mapping>,
    time_zone: String,
    include_similar: bool,
    confirmed_upload: bool,
}

#[tauri::command]
pub async fn confirm_import(
    database: Store<'_>,
    sync: State<'_, Arc<SyncScheduler>>,
    state: State<'_, Arc<ImportState>>,
    request: ImportRequest,
) -> Answer<ImportResult> {
    let viewer = zone(&request.time_zone)?;
    let imports = Arc::clone(&state);
    let calendar_id = request.calendar_id.clone();
    let result = run_mutation(database, Arc::clone(&sync), move |connection| {
        let plan = super::plan(
            &imports,
            connection,
            &request.token,
            &request.calendar_id,
            request.mapping.as_ref(),
            viewer,
        )?;
        let result = super::apply(
            connection,
            &request.calendar_id,
            plan,
            request.include_similar,
            request.confirmed_upload,
            viewer,
        )?;
        imports.close();
        Ok(result)
    })
    .await?;
    sync.notify_calendar_data_changed();
    sync.schedule_calendar(calendar_id);
    Ok(result)
}

#[tauri::command]
pub fn close_import(state: State<'_, Arc<ImportState>>) {
    state.close();
}

#[tauri::command]
pub async fn export_calendar(
    app: AppHandle,
    database: Store<'_>,
    calendar_id: String,
    format: Format,
    time_zone: String,
) -> Answer<ExportResult> {
    let viewer = zone(&time_zone)?;
    let directory = app.path().download_dir().map_err(|_| Error::Storage)?;
    let exported = run(database, move |connection| {
        super::export(connection, &calendar_id, format, viewer)
    })
    .await?;
    let file = write(&directory, &exported.name, format, &exported.content).map_err(|_| {
        Error::Invalid("The file could not be saved in Downloads. Check the folder permissions.")
    })?;
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("/usr/bin/open")
        .arg("-R")
        .arg(&file)
        .status();
    Ok(ExportResult {
        file: file
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        count: exported.count,
        skipped: exported.skipped,
        unsent: exported.unsent,
    })
}
