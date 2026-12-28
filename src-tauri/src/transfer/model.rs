use super::table::Mapping;
use crate::database::Error;
use crate::events::portable::Match;
use serde::Serialize;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Refusal {
    Unknown,
    Damaged,
    TooLarge,
    Encoding,
}

impl Refusal {
    const fn message(self) -> &'static str {
        match self {
            Self::Unknown => "Choose an .ics, .csv or .xlsx file.",
            Self::Damaged => "This file is damaged or is not a calendar.",
            Self::TooLarge => {
                "This file is too large. dayctl imports up to 16 MB and 20,000 events at once."
            }
            Self::Encoding => "Save this file as UTF-8 text and try again.",
        }
    }
}

impl From<Refusal> for Error {
    fn from(refusal: Refusal) -> Self {
        Self::Invalid(refusal.message())
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    pub label: String,
    pub reason: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableOutline {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub mapping: Mapping,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedImport {
    pub token: String,
    pub name: Option<String>,
    pub table: Option<TableOutline>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub title: String,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub repeats: bool,
    pub state: Match,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub new_count: usize,
    pub existing_count: usize,
    pub similar_count: usize,
    pub guest_count: usize,
    pub skipped_count: usize,
    pub skipped: Vec<Problem>,
    pub events: Vec<Sample>,
    pub synced: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub imported: usize,
    pub skipped: usize,
}
