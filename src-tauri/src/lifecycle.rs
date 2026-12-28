use std::sync::Arc;

use tauri::Manager;

use crate::reminders::service::ReminderService;
#[cfg(target_os = "macos")]
use crate::system_appearance;
use crate::{accounts, commands, database, environment, instance, main_window, sync, transfer};
#[cfg(desktop)]
use crate::{settings_window, window_state};

pub fn set_up(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let directory = app.path().app_data_dir()?;
    environment::refuse_production_storage(
        &app.config().identifier,
        &directory,
        environment::bundle_identifier().as_deref(),
    )?;

    let lock = instance::run_exclusively(&directory, || {
        start_services(app, &directory);
    })?;
    let Some(lock) = lock else {
        eprintln!("[dayctl] Another instance already uses this data directory.");
        std::process::exit(0);
    };
    app.manage(lock);

    commands::configuration::manage_store(app)?;

    #[cfg(target_os = "macos")]
    system_appearance::observe(app.handle());

    #[cfg(target_os = "ios")]
    fill_safe_areas(app)?;

    #[cfg(desktop)]
    restore_window(app)?;

    app.state::<Arc<ReminderService>>().inner().start();
    app.state::<Arc<sync::SyncScheduler>>().inner().start();

    Ok(())
}

pub fn handle_event(app_handle: &tauri::AppHandle, event: tauri::RunEvent) {
    if matches!(event, tauri::RunEvent::Exit) {
        #[cfg(desktop)]
        if let Some(store) = app_handle.try_state::<window_state::WindowStateStore>() {
            let _ = store.save();
        }
        if let Some(reminders) = app_handle.try_state::<Arc<ReminderService>>() {
            reminders.stop();
        }
        if let Some(scheduler) = app_handle.try_state::<Arc<sync::SyncScheduler>>() {
            scheduler.shutdown();
        }
    }
    #[cfg(target_os = "macos")]
    if matches!(event, tauri::RunEvent::Reopen { .. }) {
        main_window::show(app_handle);
    }
    #[cfg(desktop)]
    if let tauri::RunEvent::ExitRequested { code, api, .. } = &event
        && code.is_none()
        && let Some(scheduler) = app_handle.try_state::<Arc<sync::SyncScheduler>>()
        && scheduler.reserve_shutdown(false).is_err()
    {
        api.prevent_exit();
    }
}

fn start_services(app: &tauri::App, directory: &std::path::Path) {
    let path = directory.join("dayctl.sqlite3");

    #[cfg(target_os = "macos")]
    accounts::credentials::set_application_identifier(&app.config().identifier);

    let database = Arc::new(database::Database::owning_process(path));
    let sync_engine = Arc::new(sync::SyncEngine::new(Arc::clone(&database)));
    let scheduler = sync::SyncScheduler::new(sync_engine, app.handle().clone());

    app.manage(ReminderService::new(
        app.handle().clone(),
        Arc::clone(&database),
    ));
    app.manage(database);
    app.manage(scheduler);
    app.manage(Arc::new(accounts::AuthState::default()));
    app.manage(Arc::new(transfer::ImportState::default()));
    app.manage(Arc::new(accounts::disconnect::DisconnectRegistry::default()));
}

#[cfg(desktop)]
fn restore_window(app: &tauri::App) -> tauri::Result<()> {
    let path = app.path().app_config_dir()?.join(window_state::FILE_NAME);
    let store = window_state::WindowStateStore::open(path);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window_state::restore(&window, &store);
    }
    app.manage(store);

    Ok(())
}

#[cfg(desktop)]
pub fn track_window(window: &tauri::Window, event: &tauri::WindowEvent) {
    if window.label() != main_window::LABEL {
        return;
    }
    let reminders = window.try_state::<Arc<ReminderService>>();

    let store = window.try_state::<window_state::WindowStateStore>();

    match event {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
            if let (Some(store), Some(target)) = (&store, window.get_webview_window(window.label()))
            {
                window_state::observe(&target, store);
            }
        }
        tauri::WindowEvent::Focused(focused) => {
            if let Some(reminders) = reminders {
                reminders.set_main_focused(*focused);
            }
        }
        tauri::WindowEvent::CloseRequested { api, .. } => {
            if let Some(store) = store {
                let _ = store.save();
            }
            if reminders.is_some_and(|reminders| reminders.settings().keeps_running()) {
                api.prevent_close();
                main_window::hide(window.app_handle());
            }
        }
        tauri::WindowEvent::Destroyed => {
            if let Some(settings) = window.get_webview_window(settings_window::LABEL) {
                let _ = settings.close();
            }
        }
        _ => {}
    }
}

#[cfg(target_os = "ios")]
fn fill_safe_areas(app: &tauri::App) -> tauri::Result<()> {
    use objc2::{msg_send, rc::Retained, runtime::AnyObject};
    const NEVER: isize = 2;

    for webview in app.webview_windows().values() {
        webview.with_webview(|platform| unsafe {
            let view: &AnyObject = &*platform.inner().cast();
            let scroll_view: Retained<AnyObject> = msg_send![view, scrollView];
            let _: () = msg_send![&*scroll_view, setContentInsetAdjustmentBehavior: NEVER];
        })?;
    }

    Ok(())
}
