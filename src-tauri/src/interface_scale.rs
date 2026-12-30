use tauri::WebviewWindow;

use crate::commands::app_info::IpcError;

const PERCENTAGES: std::ops::RangeInclusive<u32> = 80..=150;

#[tauri::command]
pub fn set_interface_scale(window: WebviewWindow, percent: u32) -> Result<(), IpcError> {
    let error = || IpcError {
        code: "INTERFACE_SCALE_FAILED".to_owned(),
        message: "Unable to change the interface scale".to_owned(),
        detail: None,
    };

    if !PERCENTAGES.contains(&percent) {
        return Err(error());
    }

    window
        .set_zoom(f64::from(percent) / 100.0)
        .map_err(|_| error())
}
