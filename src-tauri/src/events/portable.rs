mod gathering;
mod insertion;
mod matching;
pub use gathering::gather;
pub use insertion::insert;
pub use matching::{Match, is_synced, matches};

use chrono::{DateTime, Days, SecondsFormat, Utc};

use super::model::EventInput;
use super::series::{Details, SeriesException, SeriesInput};
use super::validation::{validate_text, validate_untitled_event};
use crate::database::Error;
use crate::recurrence::{Limits, Schedule};

#[derive(Clone, Debug)]
pub enum PortableContent {
    Event(EventInput),
    Series(Box<SeriesInput>, Vec<SeriesException>),
}

#[derive(Clone, Debug)]
pub struct Portable {
    pub uid: String,
    pub content: PortableContent,
    pub guests: bool,
}

pub enum PortableItem {
    Resource(String),
    Event(Portable),
}

fn timestamp(instant: DateTime<Utc>) -> String {
    instant.to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn range(schedule: &Schedule, viewer: chrono_tz::Tz) -> (bool, String, String) {
    match schedule {
        Schedule::AllDay { start, days } => (
            true,
            start.to_string(),
            (*start + Days::new(u64::from(*days))).to_string(),
        ),
        Schedule::Timed { .. } => {
            let (start, end) = schedule.bounds(viewer);
            (false, timestamp(start), timestamp(end))
        }
    }
}

fn as_input(details: &Details, schedule: &Schedule, viewer: chrono_tz::Tz) -> EventInput {
    let (all_day, starts_at, ends_at) = range(schedule, viewer);
    EventInput {
        calendar_id: None,
        title: details.title.clone(),
        all_day,
        starts_at,
        ends_at,
        location: details.location.clone(),
        description: details.description.clone(),
    }
}

impl Portable {
    pub fn first(&self, viewer: chrono_tz::Tz) -> EventInput {
        match &self.content {
            PortableContent::Event(input) => input.clone(),
            PortableContent::Series(series, _) => {
                as_input(&series.details, &series.schedule, viewer)
            }
        }
    }

    pub fn repeats(&self) -> bool {
        matches!(self.content, PortableContent::Series(..))
    }

    pub fn check(&self, synced: bool) -> std::result::Result<(), &'static str> {
        let message = |error: Error| match error {
            Error::Invalid(message) => message,
            _ => "This event is not valid.",
        };
        match &self.content {
            PortableContent::Event(input) => validate_untitled_event(input.clone())
                .map(|_| ())
                .map_err(message),
            PortableContent::Series(series, exceptions) => {
                let details = std::iter::once(&series.details).chain(
                    exceptions
                        .iter()
                        .filter_map(|exception| exception.replacement.as_ref())
                        .map(|replacement| &replacement.details),
                );
                for item in details {
                    validate_text(
                        &item.title,
                        item.location.clone(),
                        item.description.clone(),
                        false,
                    )
                    .map_err(message)?;
                }
                let recurrence = &series.recurrence;
                if exceptions.len() + recurrence.rdates.len() + recurrence.exdates.len()
                    > Limits::default().max_dates
                {
                    return Err("This series has too many changed dates.");
                }
                let plain = exceptions.is_empty()
                    && recurrence.rdates.is_empty()
                    && recurrence.exdates.is_empty()
                    && recurrence.rule.is_some();
                if synced && !plain {
                    return Err(
                        "Series with changed or removed dates can only be imported into a local calendar.",
                    );
                }
                Ok(())
            }
        }
    }
}
