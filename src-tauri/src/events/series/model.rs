use crate::recurrence::{Recurrence, Schedule};
use chrono::NaiveDateTime;

#[derive(Clone, Debug, PartialEq)]
pub struct Details {
    pub title: String,
    pub location: Option<String>,
    pub description: Option<String>,
}

#[derive(Clone, Debug)]
pub struct SeriesInput {
    pub details: Details,
    pub schedule: Schedule,
    pub recurrence: Recurrence,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Override {
    pub details: Details,
    pub schedule: Schedule,
}

#[derive(Clone, Debug, PartialEq)]
pub struct SeriesException {
    pub position: NaiveDateTime,
    pub replacement: Option<Override>,
}

#[derive(Clone, Debug)]
pub struct Series {
    pub id: String,
    pub revision: i64,
    pub calendar_id: String,
    pub details: Details,
    pub schedule: Schedule,
    pub recurrence: Recurrence,
    pub exceptions: Vec<SeriesException>,
}
