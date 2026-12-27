use std::sync::Arc;

use tauri::{AppHandle, State};

use super::deliveries::{self, Deliveries, Target};
use super::native;
use super::permission::Permission;
use super::service::ReminderService;
use crate::commands::app_info::IpcError;

type Service<'a> = State<'a, Arc<ReminderService>>;
type Answer<T> = Result<T, IpcError>;

#[tauri::command]
pub fn notification_permission(service: Service<'_>) -> Permission {
    native::refresh_permission(&service);
    service.permission()
}

#[tauri::command]
pub fn request_notification_permission(service: Service<'_>) {
    native::request_permission(&service);
}

#[tauri::command(async)]
pub fn open_notification_settings(app: AppHandle) -> Answer<()> {
    native::open_system_settings(&app.config().identifier)
}

#[tauri::command(async)]
pub fn send_test_notification(service: Service<'_>) -> Answer<bool> {
    Ok(service.send_test()?)
}

#[tauri::command(async)]
pub fn list_reminders(service: Service<'_>) -> Answer<Deliveries> {
    Ok(service.list()?)
}

#[tauri::command(async)]
pub fn snooze_reminder(service: Service<'_>, id: String, minutes: Option<i64>) -> Answer<()> {
    Ok(service.snooze(&id, minutes)?)
}

#[tauri::command(async)]
pub fn dismiss_reminder(service: Service<'_>, id: String) -> Answer<()> {
    Ok(service.dismiss(&id)?)
}

#[tauri::command(async)]
pub fn clear_reminder_history(service: Service<'_>, id: Option<String>) -> Answer<()> {
    Ok(service.edit_history(|connection| deliveries::clear(connection, id.as_deref()))?)
}

#[tauri::command(async)]
pub fn mark_reminders_read(service: Service<'_>) -> Answer<()> {
    Ok(service.edit_history(deliveries::mark_read)?)
}

#[tauri::command]
pub fn take_pending_open(service: Service<'_>) -> Option<Target> {
    service.take_pending_open()
}

#[tauri::command]
pub fn open_calendar_event(service: Service<'_>, target: Target) {
    service.open(target);
}
