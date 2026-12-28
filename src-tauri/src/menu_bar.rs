pub mod agenda;
use agenda::toggle;

use std::cell::RefCell;

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol};
use objc2::{
    AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel,
};
use objc2_app_kit::{
    NSCellImagePosition, NSEvent, NSImage, NSPopover, NSStatusBar, NSStatusItem,
    NSVariableStatusItemLength,
};
use objc2_foundation::{NSData, NSSize, NSString};
use tauri::{AppHandle, Manager};

pub const LABEL: &str = "agenda";
const SHOWN_EVENT: &str = "dayctl://agenda-shown";
const ICON: f64 = 18.0;
const WIDTH: f64 = 340.0;
const HEIGHT: f64 = 360.0;
const HEIGHTS: std::ops::RangeInclusive<f64> = 140.0..=560.0;

struct MenuBar {
    item: Retained<NSStatusItem>,
    _target: Retained<Target>,
    popover: Option<Retained<NSPopover>>,
    monitor: Option<Retained<AnyObject>>,
}

impl Drop for MenuBar {
    fn drop(&mut self) {
        if let Some(monitor) = self.monitor.take() {
            unsafe { NSEvent::removeMonitor(&monitor) };
        }
        if let Some(popover) = &self.popover {
            popover.close();
        }
        NSStatusBar::systemStatusBar().removeStatusItem(&self.item);
    }
}

thread_local! {
    static MENU_BAR: RefCell<Option<MenuBar>> = const { RefCell::new(None) };
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = AppHandle]
    struct Target;

    unsafe impl NSObjectProtocol for Target {}

    impl Target {
        #[unsafe(method(toggle:))]
        fn toggle(&self, _sender: Option<&AnyObject>) {
            toggle(self.ivars());
        }
    }
);

impl Target {
    fn new(app: AppHandle, mtm: MainThreadMarker) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(app);
        unsafe { msg_send![super(this), init] }
    }
}

fn on_main(app: &AppHandle, action: impl FnOnce(&AppHandle, MainThreadMarker) + Send + 'static) {
    let handle = app.clone();

    let _ = app.run_on_main_thread(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            action(&handle, mtm);
        }
    });
}

pub fn apply(app: &AppHandle, visible: bool) {
    on_main(app, move |app, mtm| {
        if !visible {
            let removed = MENU_BAR.with(|bar| bar.borrow_mut().take());
            drop(removed);
            if let Some(window) = app.get_webview_window(LABEL) {
                let _ = window.destroy();
            }
            return;
        }
        MENU_BAR.with(|bar| {
            bar.borrow_mut().get_or_insert_with(|| create(app, mtm));
        });
    });
}

fn create(app: &AppHandle, mtm: MainThreadMarker) -> MenuBar {
    let item = NSStatusBar::systemStatusBar().statusItemWithLength(NSVariableStatusItemLength);
    let target = Target::new(app.clone(), mtm);

    if let Some(button) = item.button(mtm) {
        let label = NSString::from_str("dayctl");
        let image = NSImage::initWithData(
            NSImage::alloc(),
            &NSData::with_bytes(include_bytes!("../icons/menu-bar.png")),
        );

        match image {
            Some(image) => {
                image.setSize(NSSize::new(ICON, ICON));
                image.setTemplate(true);
                image.setAccessibilityDescription(Some(&label));
                button.setImage(Some(&image));
                button.setImagePosition(NSCellImagePosition::ImageLeading);
            }
            None => button.setTitle(&label),
        }
        unsafe {
            button.setTarget(Some(&target));
            button.setAction(Some(sel!(toggle:)));
        }
    }
    MenuBar {
        item,
        _target: target,
        popover: None,
        monitor: None,
    }
}

pub fn set_countdown(app: &AppHandle, text: Option<String>) {
    on_main(app, move |_, mtm| {
        MENU_BAR.with(|bar| {
            if let Some(bar) = bar.borrow().as_ref()
                && let Some(button) = bar.item.button(mtm)
                && button.image().is_some()
            {
                button.setTitle(&NSString::from_str(text.as_deref().unwrap_or_default()));
            }
        });
    });
}

fn with_popover<T>(action: impl FnOnce(&NSPopover) -> T) -> Option<T> {
    let popover = MENU_BAR.with(|bar| bar.borrow().as_ref()?.popover.clone())?;

    Some(action(&popover))
}

fn close() {
    with_popover(|popover| popover.close());
}

#[tauri::command]
pub fn close_agenda(app: AppHandle) {
    on_main(&app, |_, _| close());
}
