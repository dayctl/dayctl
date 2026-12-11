use chrono::NaiveDateTime;

use super::time::Schedule;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    Invalid(&'static str),
    Unsupported(&'static str),
    Limit(&'static str),
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_range_days: i64,
    pub max_occurrences: u16,
    pub max_periods: i64,
    pub max_dates: usize,
}

impl Limits {
    pub fn clamped(&self) -> Self {
        let max = Self::default();
        Self {
            max_range_days: self.max_range_days.min(max.max_range_days),
            max_occurrences: self.max_occurrences.min(max.max_occurrences),
            max_periods: self.max_periods.min(max.max_periods),
            max_dates: self.max_dates.min(max.max_dates),
        }
    }
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_range_days: 732,
            max_occurrences: 5_000,
            max_periods: 99_000,
            max_dates: 1_000,
        }
    }
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Recurrence {
    pub rule: Option<String>,
    pub rdates: Vec<NaiveDateTime>,
    pub exdates: Vec<NaiveDateTime>,
}

#[derive(Clone, Copy, Debug)]
pub struct Exception {
    pub position: NaiveDateTime,
    pub replacement: Option<Schedule>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Occurrence {
    pub position: NaiveDateTime,
    pub schedule: Schedule,
    pub modified: bool,
}
