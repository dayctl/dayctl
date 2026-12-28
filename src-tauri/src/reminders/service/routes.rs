use super::super::deliveries::{self, Deliveries, Target};
use super::super::engine::{Notifier, TEST};
use super::super::native;
use super::{CHANGED_EVENT, OPEN_EVENT, ReminderService, locked, viewer};
use crate::database::{Error, Result};
use crate::main_window;
use chrono::{TimeDelta, Utc};
use tauri::Emitter;

impl ReminderService {
    pub fn open(&self, target: Target) {
        *locked(&self.pending_open) = Some(target);
        main_window::show(&self.app);
        let _ = self.app.emit_to(main_window::LABEL, OPEN_EVENT, ());
    }

    pub fn take_pending_open(&self) -> Option<Target> {
        locked(&self.pending_open).take()
    }

    pub fn list(&self) -> Result<Deliveries> {
        let now = Utc::now();
        let today = now.with_timezone(&viewer()).format("%Y-%m-%d").to_string();
        let history_days = self.settings().history_days;

        self.database
            .with(|connection| deliveries::list(connection, now, &today, history_days))
    }

    pub fn snooze(&self, id: &str, minutes: Option<i64>) -> Result<()> {
        let minutes = minutes.unwrap_or_else(|| self.settings().snooze);

        if !(1..=24 * 60).contains(&minutes) {
            return Err(Error::Invalid("Choose a snooze of up to 24 hours."));
        }
        let until = Utc::now() + TimeDelta::minutes(minutes);

        if id == TEST {
            self.present(&[self.test_alert(Some(until))]);
            return self.dismiss(id);
        }
        self.database
            .with(|connection| deliveries::snooze(connection, id, until))?;
        native::withdraw(&[id.to_owned()]);
        self.wake();
        self.announce();
        Ok(())
    }

    pub fn dismiss(&self, id: &str) -> Result<()> {
        self.database
            .with(|connection| deliveries::dismiss(connection, id))?;
        if id != TEST {
            native::withdraw(&[id.to_owned()]);
        }
        self.wake();
        self.announce();
        Ok(())
    }

    pub fn edit_history(
        &self,
        edit: impl FnOnce(&rusqlite::Connection) -> Result<()>,
    ) -> Result<()> {
        self.database.with(|connection| edit(connection))?;
        self.announce();
        Ok(())
    }

    pub(super) fn announce(&self) {
        let _ = self.app.emit(CHANGED_EVENT, ());
    }
}
