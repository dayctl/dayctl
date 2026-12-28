use crate::sync::SyncScheduler;
use std::sync::Arc;
use tauri::menu::{
    AboutMetadataBuilder, Menu, MenuBuilder, MenuEvent, MenuItemBuilder, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::commands::project_links::{ProjectPage, open_page};
use crate::{main_window, settings_window};

pub const MENU_ACTION_EVENT: &str = "menu-action";
const REPOSITORY_ITEM: &str = "repository";
const QUIT_ITEM: &str = "quit";
const SETTINGS_ITEM: &str = "settings";
const CALENDAR_ACTIONS: [&str; 6] = [
    "new-event",
    "view-day",
    "view-week",
    "view-month",
    "today",
    "toggle-sidebar",
];
const ACTIONS: [&str; 9] = [
    "settings",
    "new-event",
    "view-day",
    "view-week",
    "view-month",
    "today",
    "toggle-sidebar",
    "shortcuts",
    "check-updates",
];

pub fn is_action(id: &str) -> bool {
    ACTIONS.contains(&id)
}

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let about = AboutMetadataBuilder::new()
        .name(Some("dayctl"))
        .version(Some(env!("CARGO_PKG_VERSION")))
        .build();

    let settings = MenuItemBuilder::with_id(SETTINGS_ITEM, "Settings…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let new_event = MenuItemBuilder::with_id("new-event", "New Event").build(app)?;
    let day = MenuItemBuilder::with_id("view-day", "Day").build(app)?;
    let week = MenuItemBuilder::with_id("view-week", "Week").build(app)?;
    let month = MenuItemBuilder::with_id("view-month", "Month").build(app)?;
    let today = MenuItemBuilder::with_id("today", "Today").build(app)?;
    let sidebar = MenuItemBuilder::with_id("toggle-sidebar", "Toggle Sidebar").build(app)?;
    let shortcuts = MenuItemBuilder::with_id("shortcuts", "Keyboard Shortcuts").build(app)?;
    let repository = MenuItemBuilder::with_id(REPOSITORY_ITEM, "GitHub Repository").build(app)?;
    let check_updates =
        MenuItemBuilder::with_id("check-updates", "Check for Updates…").build(app)?;
    let quit = MenuItemBuilder::with_id(QUIT_ITEM, "Quit dayctl")
        .accelerator("CmdOrCtrl+Q")
        .build(app)?;

    let application = SubmenuBuilder::new(app, "dayctl")
        .about_with_text("About dayctl", Some(about))
        .separator()
        .item(&check_updates)
        .item(&settings)
        .separator()
        .hide_with_text("Hide dayctl")
        .hide_others()
        .show_all()
        .separator()
        .item(&quit)
        .build()?;
    let file = SubmenuBuilder::new(app, "File").item(&new_event).build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .item(&day)
        .item(&week)
        .item(&month)
        .separator()
        .item(&today)
        .separator()
        .item(&sidebar)
        .build()?;
    let window = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .separator()
        .close_window()
        .build()?;
    let help = SubmenuBuilder::new(app, "Help")
        .item(&shortcuts)
        .item(&repository)
        .build()?;

    window.set_as_windows_menu_for_nsapp()?;
    help.set_as_help_menu_for_nsapp()?;

    MenuBuilder::new(app)
        .items(&[&application, &file, &edit, &view, &window, &help])
        .build()
}

#[tauri::command]
pub fn request_quit(app: AppHandle) {
    if app.get_webview_window(main_window::LABEL).is_none() {
        if let Some(scheduler) = app.try_state::<Arc<SyncScheduler>>()
            && scheduler.reserve_shutdown(false).is_ok()
        {
            app.exit(0);
        }

        return;
    }

    if let Err(error) = app.emit_to(main_window::LABEL, MENU_ACTION_EVENT, QUIT_ITEM) {
        eprintln!("[dayctl] Unable to request application quit: {error}");
    }
}

pub fn handle_event(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();

    if id == SETTINGS_ITEM && settings_window::open(app, None).is_ok() {
        return;
    }

    if id == QUIT_ITEM {
        request_quit(app.clone());
    } else if id == REPOSITORY_ITEM {
        let _ = open_page(ProjectPage::Repository);
    } else if is_action(id) {
        if CALENDAR_ACTIONS.contains(&id) {
            main_window::show(app);
        } else {
            main_window::reveal(app);
        }
        let _ = app.emit_to("main", MENU_ACTION_EVENT, id);
    }
}

#[cfg(test)]
mod tests {
    use super::is_action;

    #[test]
    fn allows_only_declared_menu_actions() {
        assert!(is_action("settings"));
        assert!(is_action("toggle-sidebar"));
        assert!(!is_action("repository"));
        assert!(is_action("check-updates"));
        assert!(!is_action("eval"));
        assert!(!is_action(""));
    }
}
