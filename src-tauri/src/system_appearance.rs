use std::ptr::NonNull;

use block2::RcBlock;
use objc2::{ClassType, sel};
use objc2_app_kit::{
    NSColor, NSColorSpace, NSSystemColorsDidChangeNotification, NSWorkspace,
    NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification,
};
use objc2_foundation::{NSNotification, NSNotificationCenter};
use serde::Serialize;
use tauri::utils::config::Color;
use tauri::window::{Effect, EffectsBuilder};
use tauri::{AppHandle, Emitter, Theme, Webview, WebviewWindow};

const CHANGED_EVENT: &str = "system-appearance-changed";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemAppearance {
    accent: Option<String>,
    reduce_transparency: bool,
}

fn hex_channel(value: f64) -> u8 {
    (value.clamp(0.0, 1.0) * 255.0).round() as u8
}

fn accent_color() -> Option<String> {
    if !NSColor::class()
        .metaclass()
        .responds_to(sel!(controlAccentColor))
    {
        return None;
    }

    let color =
        NSColor::controlAccentColor().colorUsingColorSpace(&NSColorSpace::sRGBColorSpace())?;

    Some(format!(
        "#{:02x}{:02x}{:02x}",
        hex_channel(color.redComponent()),
        hex_channel(color.greenComponent()),
        hex_channel(color.blueComponent())
    ))
}

#[tauri::command]
pub fn system_appearance() -> SystemAppearance {
    SystemAppearance {
        accent: accent_color(),
        reduce_transparency: NSWorkspace::sharedWorkspace()
            .accessibilityDisplayShouldReduceTransparency(),
    }
}

#[tauri::command]
pub fn set_window_appearance(
    window: WebviewWindow,
    theme: Option<Theme>,
    translucent: bool,
) -> tauri::Result<()> {
    window.set_theme(theme)?;

    if !translucent {
        return window.set_effects(None);
    }

    let webview: &Webview = window.as_ref();

    webview.set_background_color(Some(Color(0, 0, 0, 0)))?;
    window.set_effects(EffectsBuilder::new().effect(Effect::Sidebar).build())
}

pub fn observe(app: &AppHandle) {
    let app = app.clone();
    let changed = RcBlock::new(move |_: NonNull<NSNotification>| {
        let _ = app.emit(CHANGED_EVENT, system_appearance());
    });
    let workspace = NSWorkspace::sharedWorkspace().notificationCenter();

    unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(NSSystemColorsDidChangeNotification),
            None,
            None,
            &changed,
        );
        workspace.addObserverForName_object_queue_usingBlock(
            Some(NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification),
            None,
            None,
            &changed,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_system_accent_as_a_hex_color() {
        let accent = accent_color().unwrap();

        assert_eq!(accent.len(), 7);
        assert!(u32::from_str_radix(accent.trim_start_matches('#'), 16).is_ok());
    }

    #[test]
    fn converts_channels_outside_the_srgb_range() {
        assert_eq!(
            (hex_channel(-0.2), hex_channel(0.5), hex_channel(1.3)),
            (0, 128, 255)
        );
    }

    #[test]
    fn serializes_for_the_interface() {
        let value = SystemAppearance {
            accent: None,
            reduce_transparency: true,
        };

        assert_eq!(
            serde_json::to_value(value).unwrap(),
            serde_json::json!({ "accent": null, "reduceTransparency": true })
        );
    }
}
