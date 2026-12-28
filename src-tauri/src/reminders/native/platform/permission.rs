use super::super::super::permission::Permission;
use super::super::super::service::ReminderService;
use super::{ANSWER_WITHIN, center};
use crate::commands::app_info::IpcError;
use block2::RcBlock;
use objc2::rc::autoreleasepool;
use objc2::runtime::Bool;
use objc2_foundation::NSError;
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNNotificationSettings,
};
use std::ptr::NonNull;
use std::sync::{Arc, mpsc};

pub fn initial_permission() -> Permission {
    match center() {
        Some(_) => Permission::NotDetermined,
        None => Permission::Unsupported,
    }
}

pub fn refresh_permission(service: &Arc<ReminderService>) {
    let Some(center) = center() else {
        return;
    };
    let service = Arc::clone(service);
    let completion = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        service.set_permission(granted(unsafe { settings.as_ref() }));
    });

    center.getNotificationSettingsWithCompletionHandler(&completion);
}

pub fn read_permission() -> Option<Permission> {
    autoreleasepool(|_| {
        let center = center()?;
        let (sender, receiver) = mpsc::channel();
        let completion = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
            let _ = sender.send(granted(unsafe { settings.as_ref() }));
        });

        center.getNotificationSettingsWithCompletionHandler(&completion);
        receiver.recv_timeout(ANSWER_WITHIN).ok()
    })
}

pub(super) fn granted(settings: &UNNotificationSettings) -> Permission {
    match settings.authorizationStatus() {
        UNAuthorizationStatus::NotDetermined => Permission::NotDetermined,
        UNAuthorizationStatus::Denied => Permission::Denied,
        _ => Permission::Authorized,
    }
}

pub fn request_permission(service: &Arc<ReminderService>) {
    let Some(center) = center() else {
        return;
    };
    let service = Arc::clone(service);
    let completion = RcBlock::new(move |_: Bool, _: *mut NSError| refresh_permission(&service));

    center.requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
        &completion,
    );
}

pub fn open_system_settings(identifier: &str) -> Result<(), IpcError> {
    std::process::Command::new("/usr/bin/open")
        .arg(format!(
            "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id={identifier}"
        ))
        .status()
        .ok()
        .filter(|status| status.success())
        .map(|_| ())
        .ok_or_else(|| IpcError {
            code: "NOTIFICATION_SETTINGS_FAILED".to_owned(),
            message: "Unable to open System Settings".to_owned(),
            detail: None,
        })
}
