#[cfg(target_os = "macos")]
pub use platform::*;
#[cfg(not(target_os = "macos"))]
pub use unsupported::*;

#[cfg(target_os = "macos")]
mod platform {
    use std::cell::OnceCell;
    use std::collections::HashSet;
    use std::ptr::NonNull;
    use std::sync::{Arc, mpsc};
    use std::time::{Duration, Instant};

    use block2::{DynBlock, RcBlock};
    use chrono::{DateTime, Datelike, Timelike, Utc};
    use objc2::rc::{Retained, autoreleasepool};
    use objc2::runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{AnyThread, DefinedClass, define_class, msg_send};
    use objc2_app_kit::{NSWorkspace, NSWorkspaceDidWakeNotification};
    use objc2_foundation::{
        NSArray, NSBundle, NSDateComponents, NSError, NSNotification, NSNotificationCenter, NSSet,
        NSString, NSSystemClockDidChangeNotification, NSSystemTimeZoneDidChangeNotification,
        NSTimeZone,
    };
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNAuthorizationStatus, UNCalendarNotificationTrigger,
        UNMutableNotificationContent, UNNotification, UNNotificationAction,
        UNNotificationActionOptions, UNNotificationCategory, UNNotificationCategoryOptions,
        UNNotificationDefaultActionIdentifier, UNNotificationDismissActionIdentifier,
        UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
        UNNotificationSettings, UNNotificationSound, UNNotificationTrigger,
        UNUserNotificationCenter, UNUserNotificationCenterDelegate,
    };

    use super::super::alert::Alert;
    use super::super::engine::{Notifier, TEST};
    use super::super::permission::Permission;
    use super::super::service::{ReminderService, Response};
    use crate::commands::app_info::IpcError;

    const ANSWER_WITHIN: Duration = Duration::from_secs(3);
    const CATEGORY: &str = "reminder";
    const OPEN: &str = "open";
    const SNOOZE: &str = "snooze";
    const DISMISS: &str = "dismiss";

    thread_local! {
        static DELEGATE: OnceCell<Retained<Delegate>> = const { OnceCell::new() };
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = AnyThread]
        #[ivars = Arc<ReminderService>]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl UNUserNotificationCenterDelegate for Delegate {
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn will_present(
                &self,
                _center: &UNUserNotificationCenter,
                notification: &UNNotification,
                completion: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
            ) {
                let id = notification.request().identifier().to_string();
                let options = if id != TEST && self.ivars().shows_in_app(&id) {
                    UNNotificationPresentationOptions::empty()
                } else {
                    UNNotificationPresentationOptions::Banner
                        | UNNotificationPresentationOptions::List
                        | UNNotificationPresentationOptions::Sound
                };

                completion.call((options,));
            }

            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did_receive(
                &self,
                _center: &UNUserNotificationCenter,
                response: &UNNotificationResponse,
                completion: &DynBlock<dyn Fn()>,
            ) {
                let action = response.actionIdentifier();
                let id = response.notification().request().identifier().to_string();
                let default = unsafe { UNNotificationDefaultActionIdentifier };
                let dismissed = unsafe { UNNotificationDismissActionIdentifier };
                let action = if *action == *default {
                    OPEN.to_owned()
                } else if *action == *dismissed {
                    DISMISS.to_owned()
                } else {
                    action.to_string()
                };

                match action.as_str() {
                    OPEN => self.ivars().respond(&id, Response::Open),
                    SNOOZE => self.ivars().respond(&id, Response::Snooze),
                    DISMISS => self.ivars().respond(&id, Response::Dismiss),
                    _ => {}
                }
                completion.call(());
            }
        }
    );

    impl Delegate {
        fn new(service: Arc<ReminderService>) -> Retained<Self> {
            let this = Self::alloc().set_ivars(service);
            unsafe { msg_send![super(this), init] }
        }
    }

    fn center() -> Option<Retained<UNUserNotificationCenter>> {
        let bundle = NSBundle::mainBundle();
        let bundled = bundle.bundleIdentifier().is_some()
            && bundle.bundlePath().to_string().ends_with(".app");

        bundled.then(UNUserNotificationCenter::currentNotificationCenter)
    }

    pub fn initial_permission() -> Permission {
        match center() {
            Some(_) => Permission::NotDetermined,
            None => Permission::Unsupported,
        }
    }

    fn action(
        id: &str,
        title: &str,
        options: UNNotificationActionOptions,
    ) -> Retained<UNNotificationAction> {
        UNNotificationAction::actionWithIdentifier_title_options(
            &NSString::from_str(id),
            &NSString::from_str(title),
            options,
        )
    }

    pub fn install(service: &Arc<ReminderService>) {
        observe_clock(service);
        let Some(center) = center() else {
            return;
        };
        let actions = [
            action(OPEN, "Open", UNNotificationActionOptions::Foreground),
            action(SNOOZE, "Snooze", UNNotificationActionOptions::empty()),
            action(DISMISS, "Dismiss", UNNotificationActionOptions::empty()),
        ];
        let category =
            UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
                &NSString::from_str(CATEGORY),
                &NSArray::from_retained_slice(&actions),
                &NSArray::new(),
                UNNotificationCategoryOptions::CustomDismissAction,
            );

        center.setNotificationCategories(&NSSet::from_retained_slice(&[category]));
        DELEGATE.with(|delegate| {
            let delegate = delegate.get_or_init(|| Delegate::new(Arc::clone(service)));
            center.setDelegate(Some(ProtocolObject::from_ref(&**delegate)));
        });
    }

    fn observe_clock(service: &Arc<ReminderService>) {
        let service = Arc::clone(service);
        let changed = RcBlock::new(move |_: NonNull<NSNotification>| service.wake());
        let center = NSNotificationCenter::defaultCenter();
        let workspace = NSWorkspace::sharedWorkspace().notificationCenter();

        unsafe {
            for name in [
                NSSystemClockDidChangeNotification,
                NSSystemTimeZoneDidChangeNotification,
            ] {
                center.addObserverForName_object_queue_usingBlock(Some(name), None, None, &changed);
            }
            workspace.addObserverForName_object_queue_usingBlock(
                Some(NSWorkspaceDidWakeNotification),
                None,
                None,
                &changed,
            );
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

    fn granted(settings: &UNNotificationSettings) -> Permission {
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

    fn trigger(at: DateTime<Utc>) -> Retained<UNCalendarNotificationTrigger> {
        let components = NSDateComponents::new();

        components.setTimeZone(Some(&NSTimeZone::timeZoneForSecondsFromGMT(0)));
        components.setYear(at.year() as isize);
        components.setMonth(at.month() as isize);
        components.setDay(at.day() as isize);
        components.setHour(at.hour() as isize);
        components.setMinute(at.minute() as isize);
        components.setSecond(at.second() as isize);
        UNCalendarNotificationTrigger::triggerWithDateMatchingComponents_repeats(&components, false)
    }

    pub fn present(alerts: &[Alert]) -> Vec<String> {
        let (sender, receiver) = mpsc::channel();

        autoreleasepool(|_| {
            let Some(center) = center() else {
                return;
            };

            for alert in alerts {
                let content = UNMutableNotificationContent::new();
                content.setTitle(&NSString::from_str(&alert.title));
                content.setBody(&NSString::from_str(&alert.body));
                content.setCategoryIdentifier(&NSString::from_str(CATEGORY));
                if alert.sound {
                    content.setSound(Some(&UNNotificationSound::defaultSound()));
                }
                let trigger = alert.at.map(trigger);
                let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
                    &NSString::from_str(&alert.id),
                    &content,
                    trigger
                        .as_deref()
                        .map(|trigger| -> &UNNotificationTrigger { trigger }),
                );
                let sender = sender.clone();
                let id = alert.id.clone();
                let completion = RcBlock::new(move |error: *mut NSError| {
                    if error.is_null() {
                        let _ = sender.send(id.clone());
                    }
                });

                center.addNotificationRequest_withCompletionHandler(&request, Some(&completion));
            }
        });
        drop(sender);

        let deadline = Instant::now() + ANSWER_WITHIN;
        let mut accepted = HashSet::new();

        while let Ok(id) = receiver.recv_timeout(deadline.saturating_duration_since(Instant::now()))
        {
            accepted.insert(id);
        }
        let rejected: Vec<_> = alerts
            .iter()
            .map(|alert| alert.id.clone())
            .filter(|id| !accepted.contains(id))
            .collect();

        if !rejected.is_empty() {
            eprintln!(
                "[dayctl] the system did not accept {} of {} notifications",
                rejected.len(),
                alerts.len()
            );
        }
        rejected
    }

    pub fn withdraw(ids: &[String]) {
        autoreleasepool(|_| {
            let Some(center) = center() else {
                return;
            };
            let ids: Vec<_> = ids.iter().map(|id| NSString::from_str(id)).collect();
            let ids = NSArray::from_retained_slice(&ids);

            center.removePendingNotificationRequestsWithIdentifiers(&ids);
            center.removeDeliveredNotificationsWithIdentifiers(&ids);
        });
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
}

#[cfg(not(target_os = "macos"))]
mod unsupported {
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
}
