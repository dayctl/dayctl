use std::sync::Arc;

use super::super::alert::Alert;
use super::super::permission::Permission;
use super::super::service::ReminderService;
use crate::commands::app_info::IpcError;

pub fn initial_permission() -> Permission {
    Permission::Unsupported
}
pub fn install(_: &Arc<ReminderService>) {}
pub fn refresh_permission(_: &Arc<ReminderService>) {}
pub fn request_permission(_: &Arc<ReminderService>) {}
pub fn read_permission() -> Option<Permission> {
    None
}
pub fn present(alerts: &[Alert]) -> Vec<String> {
    alerts.iter().map(|alert| alert.id.clone()).collect()
}
pub fn withdraw(_: &[String]) {}
pub fn open_system_settings(_: &str) -> Result<(), IpcError> {
    Err(IpcError {
        code: "UNSUPPORTED_PLATFORM".to_owned(),
        message: "Native notifications are supported on macOS only.".to_owned(),
        detail: None,
    })
}
