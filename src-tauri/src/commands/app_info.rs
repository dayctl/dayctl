use serde::Serialize;
use std::sync::Arc;
use tauri::State;

use crate::sync::SyncScheduler;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[tauri::command]
pub fn get_app_info() -> Result<AppInfo, IpcError> {
    Ok(AppInfo {
        name: "dayctl".to_owned(),
        version: env!("CARGO_PKG_VERSION").to_owned(),
        platform: if cfg!(target_os = "macos") {
            "macos".to_owned()
        } else if cfg!(target_os = "ios") {
            "ios".to_owned()
        } else if cfg!(target_os = "android") {
            "android".to_owned()
        } else {
            "other".to_owned()
        },
    })
}

#[tauri::command]
pub fn restart_application(
    app: tauri::AppHandle,
    scheduler: State<'_, Arc<SyncScheduler>>,
) -> Result<(), IpcError> {
    #[cfg(target_os = "macos")]
    {
        scheduler.reserve_shutdown(true)?;
        app.request_restart();

        Ok(())
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, scheduler);

        Err(IpcError {
            code: "UNSUPPORTED_PLATFORM".to_owned(),
            message: "Application restart is supported on macOS only".to_owned(),
            detail: None,
        })
    }
}

#[tauri::command]
pub fn quit_application(
    app: tauri::AppHandle,
    scheduler: State<'_, Arc<SyncScheduler>>,
    after_update: Option<bool>,
) -> Result<(), IpcError> {
    scheduler.reserve_shutdown(after_update.unwrap_or(false))?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{AppInfo, IpcError, get_app_info};

    #[test]
    fn returns_application_name_and_package_version() {
        assert_eq!(
            get_app_info().unwrap(),
            AppInfo {
                name: "dayctl".to_owned(),
                version: env!("CARGO_PKG_VERSION").to_owned(),
                platform: if cfg!(target_os = "macos") {
                    "macos".to_owned()
                } else if cfg!(target_os = "ios") {
                    "ios".to_owned()
                } else if cfg!(target_os = "android") {
                    "android".to_owned()
                } else {
                    "other".to_owned()
                },
            }
        );
    }

    #[test]
    fn serializes_ipc_errors_as_structured_camel_case_data() {
        let error = IpcError {
            code: "APP_INFO_FAILED".to_owned(),
            message: "Unable to load application information".to_owned(),
            detail: None,
        };

        assert_eq!(
            serde_json::to_value(error).unwrap(),
            serde_json::json!({
                "code": "APP_INFO_FAILED",
                "message": "Unable to load application information"
            })
        );
    }
}
