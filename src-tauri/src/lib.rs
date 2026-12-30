mod accounts;
#[cfg(target_os = "macos")]
mod app_icon;
mod calendars;
pub mod commands;
pub mod config;
mod database;
mod environment;
mod events;
#[cfg(target_os = "macos")]
mod haptics;
mod instance;
#[cfg(desktop)]
mod interface_scale;
mod lifecycle;
mod main_window;
#[cfg(target_os = "macos")]
mod menu;
#[cfg(target_os = "macos")]
mod menu_bar;
pub mod providers;
#[cfg_attr(not(test), allow(dead_code))]
mod recurrence;
mod reminders;
#[cfg(desktop)]
mod settings_window;
mod sync;
#[cfg(target_os = "macos")]
mod system_appearance;
mod tasks;
mod transfer;
#[cfg(desktop)]
mod window_state;

use std::sync::Arc;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu::build).on_menu_event(menu::handle_event);

    #[cfg(target_os = "macos")]
    let builder = if environment::is_development() {
        builder
    } else {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    };

    let mut context = tauri::generate_context!();
    environment::isolate(&mut context.config_mut().identifier);

    let app = builder
        .setup(lifecycle::set_up)
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            lifecycle::track_window(window, event);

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
            #[cfg(desktop)]
            settings_window::open_settings_window,
            #[cfg(desktop)]
            interface_scale::set_interface_scale,
            #[cfg(target_os = "macos")]
            system_appearance::system_appearance,
            #[cfg(target_os = "macos")]
            system_appearance::set_window_appearance,
            #[cfg(target_os = "macos")]
            haptics::perform_haptic_feedback,
            commands::app_info::restart_application,
            commands::app_info::quit_application,
            main_window::show_main_window,
            #[cfg(target_os = "macos")]
            menu::request_quit,
            #[cfg(target_os = "macos")]
            menu_bar::close_agenda,
            #[cfg(target_os = "macos")]
            menu_bar::agenda::resize_agenda,
            reminders::commands::notification_permission,
            reminders::commands::request_notification_permission,
            reminders::commands::open_notification_settings,
            reminders::commands::send_test_notification,
            reminders::commands::list_reminders,
            reminders::commands::snooze_reminder,
            reminders::commands::dismiss_reminder,
            reminders::commands::clear_reminder_history,
            reminders::commands::mark_reminders_read,
            reminders::commands::take_pending_open,
            reminders::commands::open_calendar_event,
            commands::project_links::open_project_page,
            commands::configuration::read_configuration,
            commands::configuration::write_configuration,
            commands::configuration::replace_configuration,
            commands::configuration::export_configuration,
            commands::configuration::reveal_configuration,
            commands::configuration::open_configuration,
            events::commands::list_events,
            events::commands::list_event_range,
            events::commands::recurring::create_event_series,
            events::commands::recurring::update_recurring_event,
            events::commands::recurring::delete_recurring_event,
            events::commands::create_event,
            events::commands::update_event,
            events::commands::recurring::repeat_event,
            events::commands::delete_event,
            events::commands::responses::get_invitation,
            events::commands::responses::open_event_meeting,
            events::commands::responses::respond_to_invitation,
            events::commands::responses::withdraw_invitation_response,
            tasks::commands::list_tasks,
            tasks::commands::list_completed_tasks,
            tasks::commands::list_task_range,
            tasks::commands::change_tasks,
            tasks::commands::rename_task_tag,
            tasks::commands::open_task_link,
            transfer::commands::open_import,
            transfer::commands::preview_import,
            transfer::commands::confirm_import,
            transfer::commands::close_import,
            transfer::commands::export_calendar,
            calendars::commands::list_calendars,
            calendars::groups::commands::list_calendar_groups,
            calendars::groups::commands::create_calendar_group,
            calendars::groups::commands::update_calendar_group,
            calendars::groups::commands::reorder_calendar_groups,
            calendars::groups::commands::delete_calendar_group,
            calendars::groups::commands::assign_calendar_group,
            calendars::groups::commands::place_calendar,
            calendars::commands::calendar_access,
            calendars::commands::discard_inaccessible_calendar,
            calendars::commands::create_local_calendar,
            calendars::commands::delete_local_calendar,
            calendars::commands::update_local_calendar,
            calendars::commands::update_calendar_presentation,
            accounts::commands::common::list_accounts,
            accounts::commands::google::google_setup_status,
            accounts::commands::google::connect_google,
            accounts::commands::outlook::connect_outlook,
            accounts::commands::caldav::connect_caldav,
            accounts::commands::subscription::subscribe_calendar,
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
        .build(context)
        .expect("error while building tauri application");
    app.run(lifecycle::handle_event);
}
