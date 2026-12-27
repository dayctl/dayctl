use std::sync::Arc;

use tauri::{AppHandle, Manager, State};

use crate::config::path::configuration_file;
use crate::config::{
    ConfigurationError, ConfigurationSnapshot, ConfigurationStore, ConfigurationUpdate,
};
use crate::reminders::service::ReminderService;

pub fn manage_store(app: &tauri::App) -> tauri::Result<()> {
    let file = match configuration_file() {
        Some(file) if !cfg!(target_os = "ios") => file,
        _ => app.path().app_config_dir()?.join("dayctl.toml"),
    };

    app.manage(ConfigurationStore::new(file));

    Ok(())
}

#[tauri::command(async)]
pub fn read_configuration(
    store: State<'_, ConfigurationStore>,
    reminders: State<'_, Arc<ReminderService>>,
) -> ConfigurationSnapshot {
    reminders.configuration_changed();
    store.read()
}

#[tauri::command(async)]
pub fn write_configuration(
    store: State<'_, ConfigurationStore>,
    reminders: State<'_, Arc<ReminderService>>,
    updates: Vec<ConfigurationUpdate>,
) -> Result<ConfigurationSnapshot, ConfigurationError> {
    let snapshot = store.update(&updates)?;

    reminders.configuration_changed();
    Ok(snapshot)
}

#[tauri::command(async)]
pub fn replace_configuration(
    store: State<'_, ConfigurationStore>,
    reminders: State<'_, Arc<ReminderService>>,
    text: Option<String>,
) -> Result<ConfigurationSnapshot, ConfigurationError> {
    let snapshot = store.replace(text.as_deref())?;

    reminders.configuration_changed();
    Ok(snapshot)
}

#[tauri::command(async)]
pub fn export_configuration(
    app: AppHandle,
    store: State<'_, ConfigurationStore>,
) -> Result<(), ConfigurationError> {
    store.ensure_file()?;

    let failed = |error: String| ConfigurationError {
        code: "CONFIG_EXPORT_FAILED".to_owned(),
        message: error,
    };
    let directory = app
        .path()
        .download_dir()
        .map_err(|error| failed(error.to_string()))?;
    let copy = store
        .export_to(&directory)
        .map_err(|error| failed(error.to_string()))?;

    reveal(&copy)
}

#[tauri::command(async)]
pub fn reveal_configuration(
    store: State<'_, ConfigurationStore>,
) -> Result<(), ConfigurationError> {
    store.ensure_file()?;
    reveal(store.file())
}

#[tauri::command(async)]
pub fn open_configuration(store: State<'_, ConfigurationStore>) -> Result<(), ConfigurationError> {
    store.ensure_file()?;
    launch("-t", store.file())
}

fn reveal(file: &std::path::Path) -> Result<(), ConfigurationError> {
    launch("-R", file)
}

#[cfg(target_os = "macos")]
fn launch(mode: &str, file: &std::path::Path) -> Result<(), ConfigurationError> {
    std::process::Command::new("/usr/bin/open")
        .arg(mode)
        .arg(file)
        .status()
        .map(|_| ())
        .map_err(|error| ConfigurationError {
            code: "CONFIG_OPEN_FAILED".to_owned(),
            message: error.to_string(),
        })
}

#[cfg(not(target_os = "macos"))]
fn launch(_mode: &str, _file: &std::path::Path) -> Result<(), ConfigurationError> {
    Err(ConfigurationError {
        code: "UNSUPPORTED_PLATFORM".to_owned(),
        message: "Opening the configuration file is supported on macOS only.".to_owned(),
    })
}
