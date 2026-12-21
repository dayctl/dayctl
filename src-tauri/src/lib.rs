mod accounts;
mod calendars;
pub mod commands;
mod database;
mod events;
mod instance;
#[cfg(target_os = "macos")]
mod menu;
pub mod providers;
#[cfg_attr(not(test), allow(dead_code))]
mod recurrence;
mod sync;
#[cfg(desktop)]
mod window_state;

use std::sync::Arc;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(target_os = "macos")]
    let builder = builder
        .plugin(
            tauri_plugin_updater::Builder::new()
                .target("darwin-universal")
                .build(),
        )
        .menu(menu::build)
        .on_menu_event(menu::handle_event);

    let app = builder
        .setup(|app| {
            let directory = app.path().app_data_dir()?;

            let lock = instance::run_exclusively(&directory, || {
                start_services(app, &directory);
            })?;
            let Some(lock) = lock else {
                eprintln!("[dayctl] Another instance already uses this data directory.");
                std::process::exit(0);
            };
            app.manage(lock);

            #[cfg(target_os = "ios")]
            fill_safe_areas(app)?;

            #[cfg(desktop)]
            restore_window(app)?;

            app.state::<Arc<sync::SyncScheduler>>().inner().start();

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }

            #[cfg(desktop)]
            track_window(window, event);

            if let tauri::WindowEvent::Focused(focused) = event
                && let Some(scheduler) = window.try_state::<Arc<sync::SyncScheduler>>()
            {
                scheduler.set_foreground(*focused);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info::get_app_info,
            commands::login_item::login_item_status,
            commands::login_item::set_login_item,
            #[cfg(desktop)]
            window_state::set_window_restore,
            commands::app_info::restart_application,
            commands::app_info::quit_application,
            commands::repository::open_repository,
            events::commands::list_events,
            events::commands::list_event_range,
            events::commands::create_event_series,
            events::commands::update_recurring_event,
            events::commands::delete_recurring_event,
            events::commands::create_event,
            events::commands::update_event,
            events::commands::repeat_event,
            events::commands::delete_event,
            calendars::commands::list_calendars,
            calendars::commands::create_local_calendar,
            calendars::commands::delete_local_calendar,
            calendars::commands::update_local_calendar,
            calendars::commands::update_calendar_presentation,
            accounts::commands::common::list_accounts,
            accounts::commands::google::google_setup_status,
            accounts::commands::google::connect_google,
            accounts::commands::caldav::connect_caldav,
            accounts::commands::reconnect::reconnect_google,
            accounts::commands::google::cancel_google_authorization,
            accounts::commands::disconnect::disconnect_account,
            accounts::commands::disconnect::cancel_disconnect_account,
            sync::commands::synchronize_account,
            sync::commands::list_calendar_providers,
            sync::commands::get_account_sync_status,
            sync::commands::list_sync_conflicts,
            sync::commands::get_sync_conflict,
            sync::commands::resolve_sync_conflict,
            sync::commands::begin_update_install,
            sync::commands::finish_update_install
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    app.run(|app_handle, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            #[cfg(desktop)]
            if let Some(store) = app_handle.try_state::<window_state::WindowStateStore>() {
                let _ = store.save();
            }
            if let Some(scheduler) = app_handle.try_state::<Arc<sync::SyncScheduler>>() {
                scheduler.shutdown();
            }
        }
        #[cfg(desktop)]
        if let tauri::RunEvent::ExitRequested { code, api, .. } = &event
            && code.is_none()
            && let Some(scheduler) = app_handle.try_state::<Arc<sync::SyncScheduler>>()
            && scheduler.reserve_shutdown(false).is_err()
        {
            api.prevent_exit();
        }
    });
}

fn start_services(app: &tauri::App, directory: &std::path::Path) {
    let path = directory.join("dayctl.sqlite3");

    #[cfg(target_os = "macos")]
    accounts::credentials::set_application_identifier(&app.config().identifier);

    let database = Arc::new(database::Database::owning_process(path));
    let sync_engine = Arc::new(sync::SyncEngine::new(Arc::clone(&database)));
    let scheduler = sync::SyncScheduler::new(sync_engine, app.handle().clone());

    app.manage(database);
    app.manage(scheduler);
    app.manage(Arc::new(accounts::AuthState::default()));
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
fn track_window(window: &tauri::Window, event: &tauri::WindowEvent) {
    let Some(store) = window.try_state::<window_state::WindowStateStore>() else {
        return;
    };

    match event {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
            if let Some(main) = window.get_webview_window("main") {
                window_state::observe(&main, &store);
            }
        }
        tauri::WindowEvent::CloseRequested { .. } => {
            let _ = store.save();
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
