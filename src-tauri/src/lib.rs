mod accounts;
mod calendars;
pub mod commands;
mod database;
mod events;
#[cfg(target_os = "macos")]
mod menu;
pub mod providers;
#[cfg_attr(not(test), allow(dead_code))]
mod recurrence;
mod sync;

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
            let path = app.path().app_data_dir()?.join("yellowey.sqlite3");

            let database = Arc::new(database::Database::new(path));
            let sync_engine = Arc::new(sync::SyncEngine::new(Arc::clone(&database)));

            let scheduler = sync::SyncScheduler::new(sync_engine, app.handle().clone());

            app.manage(database);
            app.manage(Arc::clone(&scheduler));
            app.manage(Arc::new(accounts::AuthState::default()));
            app.manage(Arc::new(std::sync::atomic::AtomicBool::new(false)));

            #[cfg(target_os = "ios")]
            fill_safe_areas(app)?;

            scheduler.start();

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }

            if let tauri::WindowEvent::Focused(focused) = event
                && let Some(scheduler) = window.try_state::<Arc<sync::SyncScheduler>>()
            {
                scheduler.set_foreground(*focused);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info::get_app_info,
            commands::app_info::restart_application,
            commands::app_info::acknowledge_native_quit,
            commands::app_info::quit_application,
            commands::repository::open_repository,
            events::commands::list_events,
            events::commands::list_event_range,
            events::commands::create_event_series,
            events::commands::update_recurring_event,
            events::commands::delete_recurring_event,
            events::commands::create_event,
            events::commands::update_event,
            events::commands::delete_event,
            calendars::commands::list_calendars,
            calendars::commands::create_local_calendar,
            calendars::commands::delete_local_calendar,
            calendars::commands::update_local_calendar,
            calendars::commands::update_calendar_presentation,
            accounts::commands::list_accounts,
            accounts::commands::google_setup_status,
            accounts::commands::connect_google,
            accounts::commands::reconnect_google,
            accounts::commands::cancel_google_authorization,
            accounts::commands::disconnect_account,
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
        if matches!(event, tauri::RunEvent::Exit)
            && let Some(scheduler) = app_handle.try_state::<Arc<sync::SyncScheduler>>()
        {
            scheduler.shutdown();
        }
    });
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
