use super::MENU_BAR;
use super::{HEIGHT, HEIGHTS, LABEL, SHOWN_EVENT, WIDTH, close, on_main, with_popover};
use block2::RcBlock;
use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2_app_kit::{
    NSApplication, NSEvent, NSEventMask, NSPopover, NSPopoverBehavior, NSView, NSViewController,
    NSVisualEffectBlendingMode, NSVisualEffectMaterial, NSVisualEffectState, NSVisualEffectView,
};
use objc2_foundation::{NSRectEdge, NSSize};
use std::ptr::NonNull;
use tauri::utils::config::{Color, WebviewUrl};
use tauri::{AppHandle, Emitter, Manager, WebviewWindowBuilder};

pub(super) fn toggle(app: &AppHandle) {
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

pub(super) fn prepare(app: &AppHandle) -> tauri::Result<()> {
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

pub(super) fn controller_view(popover: &NSPopover) -> Option<Retained<NSView>> {
    popover
        .contentViewController()?
        .view()
        .subviews()
        .firstObject()
}

#[tauri::command]
pub fn resize_agenda(app: AppHandle, height: f64, scale: f64) {
    let height = height.clamp(*HEIGHTS.start(), *HEIGHTS.end()) * scale;
    let width = WIDTH * scale;

    if height.is_finite() && (0.5..=2.0).contains(&scale) {
        on_main(&app, move |_, _| {
            with_popover(|popover| popover.setContentSize(NSSize::new(width, height)));
        });
    }
}
