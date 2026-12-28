use super::super::alert::Alert;
use chrono::{DateTime, Utc};
use chrono_tz::Tz;

pub trait Notifier: Send + Sync {
    fn authorized(&self) -> bool;
    fn shows_in_app(&self, id: &str) -> bool;
    fn present(&self, alerts: &[Alert]) -> Vec<String>;
    fn withdraw(&self, ids: &[String]);
}

pub struct Context {
    pub now: DateTime<Utc>,
    pub viewer: Tz,
    pub started_at: DateTime<Utc>,
    pub register_again: bool,
}

#[derive(Debug, PartialEq)]
pub struct Outcome {
    pub wake_at: DateTime<Utc>,
    pub changed: bool,
}

pub(super) struct Stored {
    pub(super) state: String,
    pub(super) snoozed_until: Option<i64>,
}
