mod alerts;
mod permission;
pub use alerts::{present, withdraw};
pub use permission::{
    initial_permission, open_system_settings, read_permission, refresh_permission,
    request_permission,
};

use std::cell::OnceCell;
use std::ptr::NonNull;
use std::sync::Arc;
use std::time::Duration;

use block2::{DynBlock, RcBlock};
use objc2::rc::Retained;
use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{AnyThread, DefinedClass, define_class, msg_send};
use objc2_app_kit::{NSWorkspace, NSWorkspaceDidWakeNotification};
use objc2_foundation::{
    NSArray, NSBundle, NSNotification, NSNotificationCenter, NSSet, NSString,
    NSSystemClockDidChangeNotification, NSSystemTimeZoneDidChangeNotification,
};
use objc2_user_notifications::{
    UNNotification, UNNotificationAction, UNNotificationActionOptions, UNNotificationCategory,
    UNNotificationCategoryOptions, UNNotificationDefaultActionIdentifier,
    UNNotificationDismissActionIdentifier, UNNotificationPresentationOptions,
    UNNotificationResponse, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};

use super::super::engine::{Notifier, TEST};
use super::super::service::{ReminderService, Response};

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
    let bundled =
        bundle.bundleIdentifier().is_some() && bundle.bundlePath().to_string().ends_with(".app");

    bundled.then(UNUserNotificationCenter::currentNotificationCenter)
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
    let category = UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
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
