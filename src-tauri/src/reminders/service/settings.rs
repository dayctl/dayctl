use super::super::alert::Alert;
use super::super::deliveries::{self};
use super::super::engine::{Notifier, TEST};
use super::super::native;
use super::super::permission::Permission;
use super::super::settings::Settings;
use super::{ReminderService, locked};
use crate::config::ConfigurationStore;
use crate::database::{Error, Result};
use crate::main_window;
#[cfg(target_os = "macos")]
use crate::{app_icon, menu_bar};
use chrono::{DateTime, Utc};
use std::sync::atomic::Ordering;
use tauri::Manager;

impl ReminderService {
    pub fn settings(&self) -> Settings {
        locked(&self.settings).clone()
    }

    pub fn configuration_changed(&self) {
        let Some(store) = self.app.try_state::<ConfigurationStore>() else {
            return;
        };
        let snapshot = store.read();

        if snapshot.error.is_some() {
            return;
        }
        let next = Settings::read(snapshot.data.as_ref());
        let previous = std::mem::replace(&mut *locked(&self.settings), next.clone());

        #[cfg(target_os = "macos")]
        {
            menu_bar::apply(&self.app, next.menu_bar);
            app_icon::apply(&self.app, app_icon::AppIcon::read(snapshot.data.as_ref()));
        }
        if previous.keeps_running() && !next.keeps_running() {
            main_window::reveal(&self.app);
        }
        if previous != next {
            self.wake();
        }
    }

    pub fn permission(&self) -> Permission {
        Permission::from(self.permission.load(Ordering::SeqCst))
    }

    pub fn set_permission(&self, permission: Permission) {
        if self.permission.swap(permission as u8, Ordering::SeqCst) != permission as u8 {
            self.wake();
            self.announce();
        }
    }

    pub fn send_test(&self) -> Result<bool> {
        let settings = self.settings();

        if let Some(permission) = native::read_permission() {
            self.set_permission(permission);
        }
        if settings.native && self.authorized() && self.present(&[self.test_alert(None)]).is_empty()
        {
            return Ok(true);
        }
        if !settings.in_app {
            return Err(Error::Invalid(
                "Turn on native or in-app alerts to send a test notification.",
            ));
        }
        self.edit_history(|connection| deliveries::insert_test(connection, Utc::now()))?;
        Ok(false)
    }

    pub(super) fn test_alert(&self, at: Option<DateTime<Utc>>) -> Alert {
        Alert {
            id: TEST.to_owned(),
            title: "Test notification".to_owned(),
            body: "Reminders for your events look like this.".to_owned(),
            sound: self.settings().sound,
            at,
        }
    }
}
