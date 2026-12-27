use std::cell::RefCell;
use std::ptr::NonNull;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol};
use objc2::{
    AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel,
};
use objc2_app_kit::{
    NSApplication, NSCellImagePosition, NSEvent, NSEventMask, NSImage, NSPopover,
    NSPopoverBehavior, NSStatusBar, NSStatusItem, NSVariableStatusItemLength, NSView,
    NSViewController, NSVisualEffectBlendingMode, NSVisualEffectMaterial, NSVisualEffectState,
    NSVisualEffectView,
};
use objc2_foundation::{NSData, NSRectEdge, NSSize, NSString};
use tauri::utils::config::{Color, WebviewUrl};
use tauri::{AppHandle, Emitter, Manager, WebviewWindowBuilder};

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

fn toggle(app: &AppHandle) {
    if with_popover(|popover| popover.isShown()) == Some(true) {
        close();
        return;
    }
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };

    if with_popover(|_| ()).is_none() && prepare(app).is_err() {
        eprintln!("[dayctl] the menu bar calendar could not be created");
        return;
    }
    let button = MENU_BAR.with(|bar| bar.borrow().as_ref()?.item.button(mtm));

    if let Some(button) = button {
        with_popover(|popover| {
            popover.setAppearance(Some(
                &NSApplication::sharedApplication(mtm).effectiveAppearance(),
            ));
            popover.showRelativeToRect_ofView_preferredEdge(
                button.bounds(),
                &button,
                NSRectEdge::MinY,
            );
            if let Some(window) = popover
                .contentViewController()
                .and_then(|controller| controller.view().window())
            {
                window.makeKeyWindow();
                window.makeFirstResponder(
                    controller_view(popover)
                        .as_deref()
                        .map(|view| view as &objc2_app_kit::NSResponder),
                );
            }
        });
        let _ = app.emit_to(LABEL, SHOWN_EVENT, ());
    }
}

fn controller_view(popover: &NSPopover) -> Option<Retained<NSView>> {
    popover
        .contentViewController()?
        .view()
        .subviews()
        .firstObject()
}

fn prepare(app: &AppHandle) -> tauri::Result<()> {
    let window = match app.get_webview_window(LABEL) {
        Some(window) => window,
        None => WebviewWindowBuilder::new(
            app,
            LABEL,
            WebviewUrl::App("index.html?window=agenda".into()),
        )
        .title("Menu bar calendar")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .background_color(Color(0, 0, 0, 0))
        .build()?,
    };

    window.with_webview(|platform| {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let Some(webview) = (unsafe { Retained::retain(platform.inner().cast::<NSView>()) }) else {
            return;
        };
        let size = NSSize::new(WIDTH, HEIGHT);
        let container = NSVisualEffectView::new(mtm);
        container.setMaterial(NSVisualEffectMaterial::WindowBackground);
        container.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
        container.setState(NSVisualEffectState::Active);
        container.setFrameSize(size);
        webview.removeFromSuperview();
        webview.setFrame(container.bounds());
        webview.setAutoresizingMask(
            objc2_app_kit::NSAutoresizingMaskOptions::ViewWidthSizable
                | objc2_app_kit::NSAutoresizingMaskOptions::ViewHeightSizable,
        );
        container.addSubview(&webview);

        let controller = NSViewController::new(mtm);
        controller.setView(&container);
        let popover = NSPopover::new(mtm);
        popover.setContentViewController(Some(&controller));
        popover.setContentSize(size);
        popover.setBehavior(NSPopoverBehavior::Transient);
        popover.setAnimates(false);

        let clicked = RcBlock::new(|_: NonNull<NSEvent>| close());
        let monitor = NSEvent::addGlobalMonitorForEventsMatchingMask_handler(
            NSEventMask::LeftMouseDown | NSEventMask::RightMouseDown,
            &clicked,
        );

        MENU_BAR.with(|bar| {
            if let Some(bar) = bar.borrow_mut().as_mut() {
                bar.popover = Some(popover);
                bar.monitor = monitor;
            }
        });
    })
}

fn close() {
    with_popover(|popover| popover.close());
}

#[tauri::command]
pub fn close_agenda(app: AppHandle) {
    on_main(&app, |_, _| close());
}

#[tauri::command]
pub fn resize_agenda(app: AppHandle, height: f64) {
    let height = height.clamp(*HEIGHTS.start(), *HEIGHTS.end());

    if height.is_finite() {
        on_main(&app, move |_, _| {
            with_popover(|popover| popover.setContentSize(NSSize::new(WIDTH, height)));
        });
    }
}
