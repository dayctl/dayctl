use objc2::{AnyThread, MainThreadMarker};
use objc2_app_kit::{NSApplication, NSImage};
use objc2_foundation::NSData;
use serde_json::Value;
use tauri::AppHandle;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum AppIcon {
    #[default]
    Yellow,
    Black,
    White,
}

impl AppIcon {
    pub fn read(configuration: Option<&Value>) -> Self {
        match configuration.and_then(|data| data.get("appearance")?.get("app_icon")?.as_str()) {
            Some("black") => Self::Black,
            Some("white") => Self::White,
            _ => Self::Yellow,
        }
    }

    fn image(self) -> &'static [u8] {
        match self {
            Self::Yellow => include_bytes!("../icons/app/yellow.png"),
            Self::Black => include_bytes!("../icons/app/black.png"),
            Self::White => include_bytes!("../icons/app/white.png"),
        }
    }
}

pub fn apply(app: &AppHandle, icon: AppIcon) {
    let _ = app.run_on_main_thread(move || {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let data = NSData::with_bytes(icon.image());

        if let Some(image) = NSImage::initWithData(NSImage::alloc(), &data) {
            unsafe { NSApplication::sharedApplication(mtm).setApplicationIconImage(Some(&image)) };
        }
    });
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn follows_the_setting_and_defaults_to_yellow() {
        let read = |value| AppIcon::read(Some(&json!({ "appearance": { "app_icon": value } })));

        assert_eq!(read("black"), AppIcon::Black);
        assert_eq!(read("white"), AppIcon::White);
        assert_eq!(read("blue"), AppIcon::Yellow);
        assert_eq!(AppIcon::read(None), AppIcon::Yellow);
    }

    #[test]
    fn bundles_a_readable_image_for_every_choice() {
        for icon in [AppIcon::Yellow, AppIcon::Black, AppIcon::White] {
            let data = NSData::with_bytes(icon.image());

            assert!(NSImage::initWithData(NSImage::alloc(), &data).is_some());
        }
    }
}
