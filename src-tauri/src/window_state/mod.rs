mod geometry;
mod store;

use tauri::{LogicalPosition, LogicalSize, Manager, Monitor, Runtime, WebviewWindow};

pub use geometry::{Rect, fit};
pub use store::WindowStateStore;

pub const FILE_NAME: &str = "window-state.json";

pub fn screens<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<Vec<Rect>> {
    Ok(window
        .primary_monitor()?
        .iter()
        .chain(window.available_monitors()?.iter())
        .map(screen)
        .collect())
}

fn screen(monitor: &Monitor) -> Rect {
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let position = area.position.to_logical::<f64>(scale);
    let size = area.size.to_logical::<f64>(scale);

    Rect {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    }
}

pub fn bounds<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<Rect> {
    let scale = window.scale_factor()?;
    let position = window.outer_position()?.to_logical::<f64>(scale);
    let size = window.inner_size()?.to_logical::<f64>(scale);

    Ok(Rect {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    })
}

pub fn observe<R: Runtime>(window: &WebviewWindow<R>, store: &WindowStateStore) {
    if !store.state().enabled || window.is_minimized().unwrap_or(true) {
        return;
    }

    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let maximized = window.is_maximized().unwrap_or(false);
    let normal = if fullscreen || maximized {
        None
    } else {
        bounds(window).ok()
    };
    let mut state = store.state();
    state.fullscreen = fullscreen;
    state.maximized = maximized;
    state.bounds = normal.or(state.bounds);
}

pub fn restore<R: Runtime>(
    window: &WebviewWindow<R>,
    store: &WindowStateStore,
) -> tauri::Result<()> {
    let state = *store.state();
    if !state.enabled {
        return Ok(());
    }

    let screens = screens(window)?;

    if let Some(target) = state.bounds.and_then(|saved| fit(saved, &screens)) {
        window.set_size(LogicalSize::new(target.width, target.height))?;
        window.set_position(LogicalPosition::new(target.x, target.y))?;
    }
    if state.maximized {
        window.maximize()?;
    }
    if state.fullscreen {
        window.set_fullscreen(true)?;
    }

    Ok(())
}

#[tauri::command]
pub fn set_window_restore<R: Runtime>(
    app: tauri::AppHandle<R>,
    enabled: bool,
) -> Result<(), crate::commands::app_info::IpcError> {
    let store = app.state::<WindowStateStore>();
    store
        .set_enabled(enabled)
        .and_then(|()| {
            if let Some(main) = app.get_webview_window("main") {
                observe(&main, &store);
            }
            store.save()
        })
        .map_err(|_| crate::commands::app_info::IpcError {
            code: "WINDOW_STATE_FAILED".to_owned(),
            message: "Unable to save the window preference".to_owned(),
            detail: None,
        })
}
