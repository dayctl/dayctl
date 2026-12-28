mod routes;

mod settings;
mod worker;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use chrono::TimeDelta;
use chrono_tz::Tz;
use tauri::{AppHandle, Listener};

use super::alert::Alert;
use super::deliveries::Target;
use super::engine::{self, Notifier};
use super::native;
use super::permission::Permission;
use super::settings::Settings;
#[cfg(target_os = "macos")]
use crate::app_icon;
use crate::database::Database;
use crate::main_window;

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

    pub fn set_main_focused(self: &Arc<Self>, focused: bool) {
        self.main_focused.store(focused, Ordering::SeqCst);
        if focused {
            native::refresh_permission(self);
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
}
