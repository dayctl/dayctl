use serde::Serialize;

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
        name: "Yellowey".to_owned(),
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
pub fn restart_application(app: tauri::AppHandle) -> Result<(), IpcError> {
    #[cfg(target_os = "macos")]
    {
        app.request_restart();
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Err(IpcError {
            code: "UNSUPPORTED_PLATFORM".to_owned(),
            message: "Application restart is supported on macOS only".to_owned(),
            detail: None,
        })
    }
}

#[tauri::command]
pub fn acknowledge_native_quit(
    pending: tauri::State<'_, std::sync::Arc<std::sync::atomic::AtomicBool>>,
) {
    pending.store(false, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
pub fn quit_application(
    app: tauri::AppHandle,
    pending: tauri::State<'_, std::sync::Arc<std::sync::atomic::AtomicBool>>,
) {
    pending.store(false, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::{AppInfo, IpcError, get_app_info};

    #[test]
    fn returns_application_name_and_package_version() {
        assert_eq!(
            get_app_info().unwrap(),
            AppInfo {
                name: "Yellowey".to_owned(),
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
