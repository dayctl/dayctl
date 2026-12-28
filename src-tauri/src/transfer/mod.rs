mod exporting;
mod importing;
mod model;
pub use exporting::Format;
pub use model::{ImportPreview, ImportResult, OpenedImport, Problem, Refusal};

use std::sync::{Mutex, PoisonError};

use chrono_tz::Tz;

use crate::events::portable::Portable;
use crate::providers::icalendar::{CalendarResource, CodecError, Feed};

pub mod commands;
mod csv;
mod table;
#[cfg(test)]
mod tests;
mod xlsx;
use exporting::export;
use importing::{apply, open, plan, preview};

use table::Mapping;

const SAMPLE_ROWS: usize = 5;
const SAMPLE_EVENTS: usize = 100;
const SAMPLE_PROBLEMS: usize = 50;

type Entry = std::result::Result<Portable, Problem>;

enum Content {
    Calendar(Vec<Entry>),
    Table(Vec<Vec<String>>),
}

struct Opened {
    token: String,
    content: Content,
}

#[derive(Default)]
pub struct ImportState(Mutex<Option<Opened>>);

impl ImportState {
    fn close(&self) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}

fn label(ical: &str) -> String {
    ical.lines()
        .find_map(|line| line.strip_prefix("SUMMARY:"))
        .unwrap_or("(No title)")
        .chars()
        .take(80)
        .collect()
}

fn calendar(
    bytes: &[u8],
    viewer: Tz,
) -> std::result::Result<(Option<String>, Vec<Entry>), Refusal> {
    let feed = Feed::parse(bytes).map_err(|error| match error {
        CodecError::TooLarge => Refusal::TooLarge,
        _ => Refusal::Damaged,
    })?;
    let mut entries = Vec::new();
    for resource in feed.resources {
        let found =
            CalendarResource::parse(&resource.ical).and_then(|parsed| parsed.portable(viewer));
        match found {
            Ok(found) => entries.extend(found.into_iter().map(Ok)),
            Err(error) => entries.push(Err(Problem {
                label: label(&resource.ical),
                reason: match error {
                    CodecError::TooLarge => "This event is too large.",
                    CodecError::UnsupportedEvent => {
                        "It uses a repeat rule or time zone that dayctl does not support."
                    }
                    _ => "It is not a valid event.",
                },
            })),
        }
    }
    Ok((feed.name, entries))
}
