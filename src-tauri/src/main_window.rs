use tauri::{AppHandle, Manager};

pub const LABEL: &str = "main";

pub fn show(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.show();

    #[cfg(desktop)]
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn reveal(app: &AppHandle) {
    if app
        .get_webview_window(LABEL)
        .is_some_and(|window| !window.is_visible().unwrap_or(true))
    {
        show(app);
    }
}

#[cfg(desktop)]
pub fn hide(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };

    #[cfg(target_os = "macos")]
    if window.is_fullscreen().unwrap_or(false) {
        let _ = app.hide();
        return;
    }
    let _ = window.hide();
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) {
    show(&app);
}
