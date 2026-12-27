use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use tauri::{AppHandle, Emitter, Listener, Manager};

use super::alert::Alert;
use super::deliveries::{self, Deliveries, Target};
use super::engine::{self, Context, Notifier, TEST};
use super::permission::Permission;
use super::plan::{self, Agenda};
use super::settings::Settings;
use super::{countdown, native};
use crate::config::ConfigurationStore;
use crate::database::{Database, Error, Result};
use crate::main_window;
#[cfg(target_os = "macos")]
use crate::{app_icon, menu_bar};

const CHANGED_EVENT: &str = "dayctl://reminders-changed";
const OPEN_EVENT: &str = "dayctl://open-event";
const CALENDAR_EVENT: &str = "dayctl://calendar-data-changed";
const RETRY: TimeDelta = TimeDelta::minutes(1);
const AGENDA_AGE: TimeDelta = TimeDelta::hours(6);
const SHORTEST_WAIT: Duration = Duration::from_millis(50);
const REMEMBERED_ROUTES: usize = 200;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Response {
    Open,
    Snooze,
    Dismiss,
}

#[derive(Default)]
struct Queue {
    dirty: bool,
    stopped: bool,
    responses: Vec<(String, Response)>,
}

pub struct ReminderService {
    app: AppHandle,
    database: Arc<Database>,
    queue: Mutex<Queue>,
    changed: Condvar,
    settings: Mutex<Settings>,
    main_focused: AtomicBool,
    permission: AtomicU8,
    routes: Mutex<HashMap<String, bool>>,
    pending_open: Mutex<Option<Target>>,
}

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|error| error.into_inner())
}

fn viewer() -> Tz {
    iana_time_zone::get_timezone()
        .ok()
        .and_then(|name| name.parse().ok())
        .unwrap_or(Tz::UTC)
}

impl Notifier for ReminderService {
    fn authorized(&self) -> bool {
        self.permission() == Permission::Authorized
    }

    fn shows_in_app(&self, id: &str) -> bool {
        let shows = locked(&self.settings).in_app && self.main_focused.load(Ordering::SeqCst);
        let mut routes = locked(&self.routes);

        if routes.len() >= REMEMBERED_ROUTES && !routes.contains_key(id) {
            routes.clear();
        }
        *routes.entry(id.to_owned()).or_insert(shows)
    }

    fn present(&self, alerts: &[Alert]) -> Vec<String> {
        native::present(alerts)
    }

    fn withdraw(&self, ids: &[String]) {
        native::withdraw(ids);
    }
}

impl ReminderService {
    pub fn new(app: AppHandle, database: Arc<Database>) -> Arc<Self> {
        Arc::new(Self {
            app,
            database,
            queue: Mutex::default(),
            changed: Condvar::new(),
            settings: Mutex::new(Settings::read(None)),
            main_focused: AtomicBool::new(false),
            permission: AtomicU8::new(native::initial_permission() as u8),
            routes: Mutex::default(),
            pending_open: Mutex::default(),
        })
    }

    pub fn start(self: &Arc<Self>) {
        let listener = Arc::clone(self);

        self.app
            .listen_any(CALENDAR_EVENT, move |_| listener.wake());
        native::install(self);
        native::refresh_permission(self);
        #[cfg(target_os = "macos")]
        app_icon::apply(&self.app, app_icon::AppIcon::default());
        self.configuration_changed();

        let service = Arc::clone(self);
        thread::spawn(move || service.run());
    }

    pub fn stop(&self) {
        locked(&self.queue).stopped = true;
        self.changed.notify_all();
    }

    pub fn wake(&self) {
        locked(&self.queue).dirty = true;
        self.changed.notify_all();
    }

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

    pub fn set_main_focused(self: &Arc<Self>, focused: bool) {
        self.main_focused.store(focused, Ordering::SeqCst);
        if focused {
            native::refresh_permission(self);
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

    pub fn respond(&self, native_id: &str, response: Response) {
        let id = engine::identity(native_id).to_owned();

        if response == Response::Open {
            match Target::of(&id) {
                Some(target) => self.open(target),
                None => main_window::show(&self.app),
            }
        }
        let mut queue = locked(&self.queue);
        queue.responses.push((id, response));
        queue.dirty = true;
        self.changed.notify_all();
    }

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

    fn test_alert(&self, at: Option<DateTime<Utc>>) -> Alert {
        Alert {
            id: TEST.to_owned(),
            title: "Test notification".to_owned(),
            body: "Reminders for your events look like this.".to_owned(),
            sound: self.settings().sound,
            at,
        }
    }

    fn announce(&self) {
        let _ = self.app.emit(CHANGED_EVENT, ());
    }

    fn run(&self) {
        let started_at = Utc::now();
        let mut agenda: Option<(DateTime<Utc>, Agenda)> = None;
        let mut first = true;

        loop {
            let now = Utc::now();
            let context = Context {
                now,
                viewer: viewer(),
                started_at,
                register_again: first,
            };
            let wake_at = self.evaluate(&mut agenda, &context).unwrap_or_else(|_| {
                eprintln!("[dayctl] reminders could not be evaluated");
                agenda = None;
                now + RETRY
            });
            first = false;

            let wait = (wake_at - Utc::now())
                .to_std()
                .unwrap_or_default()
                .max(SHORTEST_WAIT);
            let (mut queue, _) = self
                .changed
                .wait_timeout_while(locked(&self.queue), wait, |queue| {
                    !queue.dirty && !queue.stopped
                })
                .unwrap_or_else(|error| error.into_inner());
            if queue.stopped {
                return;
            }
            if std::mem::take(&mut queue.dirty) {
                agenda = None;
            }
        }
    }

    fn evaluate(
        &self,
        agenda: &mut Option<(DateTime<Utc>, Agenda)>,
        context: &Context,
    ) -> Result<DateTime<Utc>> {
        if let Some(permission) = native::read_permission() {
            self.set_permission(permission);
        }
        let settings = self.settings();
        let current = match agenda.take() {
            Some(current) if (current.0..current.0 + AGENDA_AGE).contains(&context.now) => current,
            _ => (
                context.now,
                plan::agenda(&self.database, context.now, context.viewer)?,
            ),
        };
        let current = agenda.insert(current);
        let outcome = engine::reconcile(&self.database, self, &settings, &current.1, context)?;
        let responses = std::mem::take(&mut locked(&self.queue).responses);

        for (id, response) in &responses {
            let _ = match response {
                Response::Snooze => self.snooze(id, None),
                Response::Open | Response::Dismiss => self.dismiss(id),
            };
        }
        if outcome.changed {
            self.announce();
        }
        Ok(outcome
            .wake_at
            .min(self.show_countdown(&settings, &current.1, context.now)))
    }

    fn show_countdown(
        &self,
        settings: &Settings,
        agenda: &Agenda,
        now: DateTime<Utc>,
    ) -> DateTime<Utc> {
        let countdown = (settings.menu_bar && settings.countdown)
            .then(|| countdown::next(&agenda.events, now))
            .flatten();
        let next = countdown
            .as_ref()
            .map_or(now + AGENDA_AGE, |countdown| countdown.changes_at);

        #[cfg(target_os = "macos")]
        menu_bar::set_countdown(&self.app, countdown.map(|countdown| countdown.text));
        next
    }
}
