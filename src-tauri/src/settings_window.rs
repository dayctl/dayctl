use tauri::utils::config::WebviewUrl;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindowBuilder};

use crate::commands::app_info::IpcError;
use crate::window_state::{Rect, bounds, fit, screens};

pub const LABEL: &str = "settings";
const NAVIGATE_EVENT: &str = "settings-navigate";
const DEFAULT_SIZE: LogicalSize<f64> = LogicalSize::new(760.0, 640.0);
const MINIMUM_SIZE: LogicalSize<f64> = LogicalSize::new(600.0, 440.0);

fn is_section(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_lowercase())
}

fn centered(main: Rect, screens: &[Rect]) -> Option<Rect> {
    let x = main.x + main.width / 2.0;
    let y = main.y + main.height / 2.0;
    let screen = screens.iter().find(|screen| screen.contains(x, y))?;

    fit(
        Rect {
            x: x - DEFAULT_SIZE.width / 2.0,
            y: y - DEFAULT_SIZE.height / 2.0,
            width: DEFAULT_SIZE.width,
            height: DEFAULT_SIZE.height,
        },
        std::slice::from_ref(screen),
    )
}

fn centered_on_main(app: &AppHandle) -> Option<Rect> {
    let main = app.get_webview_window("main")?;

    centered(bounds(&main).ok()?, &screens(&main).ok()?)
}

pub fn open(app: &AppHandle, section: Option<&str>) -> tauri::Result<()> {
    let section = section.filter(|value| is_section(value));

    if let Some(window) = app.get_webview_window(LABEL) {
        if let Some(section) = section {
            app.emit_to(LABEL, NAVIGATE_EVENT, section)?;
        }
        window.unminimize()?;
        window.show()?;
        return window.set_focus();
    }

    let url = match section {
        Some(section) => format!("index.html?window=settings&section={section}"),
        None => "index.html?window=settings".to_owned(),
    };
    let mut builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(url.into()))
        .title("Settings")
        .inner_size(DEFAULT_SIZE.width, DEFAULT_SIZE.height)
        .min_inner_size(MINIMUM_SIZE.width, MINIMUM_SIZE.height)
        .maximizable(false)
        .visible(false)
        .on_page_load(|window, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let _ = window.show();
                let _ = window.set_focus();
            }
        });

    builder = match centered_on_main(app) {
        Some(target) => builder
            .inner_size(target.width, target.height)
            .position(target.x, target.y),
        None => builder.center(),
    };

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(LogicalPosition::new(16.0, 18.0));
    }

    builder.build().map(|_| ())
}

#[tauri::command(async)]
pub fn open_settings_window(app: AppHandle, section: Option<String>) -> Result<(), IpcError> {
    open(&app, section.as_deref()).map_err(|_| IpcError {
        code: "SETTINGS_WINDOW_FAILED".to_owned(),
        message: "Unable to open the settings window".to_owned(),
        detail: None,
    })
}

#[cfg(test)]
mod tests {
    use super::{Rect, centered, is_section};

    const SCREEN: Rect = Rect {
        x: 0.0,
        y: 25.0,
        width: 1440.0,
        height: 875.0,
    };
    const SECOND_SCREEN: Rect = Rect {
        x: 1440.0,
        y: 0.0,
        width: 1920.0,
        height: 1080.0,
    };

    fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn opens_at_the_default_size_centered_on_the_main_window() {
        assert_eq!(
            centered(rect(1500.0, 100.0, 1400.0, 900.0), &[SCREEN, SECOND_SCREEN]),
            Some(rect(1820.0, 230.0, 760.0, 640.0))
        );
    }

    #[test]
    fn stays_inside_the_screen_of_the_main_window() {
        assert_eq!(
            centered(rect(-100.0, 25.0, 500.0, 500.0), &[SCREEN]),
            Some(rect(0.0, 25.0, 760.0, 640.0))
        );
        assert_eq!(
            centered(
                rect(0.0, 0.0, 700.0, 500.0),
                &[rect(0.0, 0.0, 700.0, 500.0)]
            ),
            Some(rect(0.0, 0.0, 700.0, 500.0))
        );
    }

    #[test]
    fn ignores_a_main_window_that_is_off_screen() {
        assert_eq!(
            centered(rect(1439.0, 899.0, 1440.0, 900.0), &[SCREEN]),
            None
        );
        assert_eq!(centered(SCREEN, &[]), None);
    }

    #[test]
    fn accepts_only_plain_section_names() {
        assert!(is_section("appearance"));
        assert!(!is_section(""));
        assert!(!is_section("about&window=main"));
        assert!(!is_section("../index"));
    }
}
