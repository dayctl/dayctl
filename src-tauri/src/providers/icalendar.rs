mod changes;
mod validation;
use validation::{nested_too_deeply, valid_envelope};

use crate::events::model::EventInput;
use chrono::{DateTime, Utc};
use ical_wire::tree::line::IcalLine;
use ical_wire::{
    component::vevent::VEVENT,
    tree::cst::{IcalCst, IcalItem},
};

mod datetime;
mod feed;
mod invitation;
mod mapping;
mod recurrence;
mod series;
mod timezone;
mod transfer;
mod writer;
use validation::MAX_DEPTH;

pub use feed::{Feed, FeedResource, MAX_FEED_BYTES, digest};
pub use recurrence::Instance;
pub use transfer::export;
pub use writer::create_event;

const MAX_RESOURCE_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CodecError {
    TooLarge,
    InvalidResource,
    InvalidEvent,
    UnsupportedEvent,
}

pub struct CalendarResource<'a>(IcalCst<'a>);

impl<'a> CalendarResource<'a> {
    pub fn instances(
        &self,
        viewer: chrono_tz::Tz,
        window: (DateTime<Utc>, DateTime<Utc>),
    ) -> Result<Vec<Instance>, CodecError> {
        recurrence::instances(&self.0, viewer, window)
    }

    pub fn has_event(&self) -> bool {
        self.0.components::<VEVENT>().next().is_some()
    }

    pub fn uid(&self) -> Option<String> {
        let event = self.0.components::<VEVENT>().next()?;
        let line = property(event, "UID").ok()??;
        Some(line.raw_value_str().into_owned())
    }

    pub fn is_editable(&self) -> bool {
        self.0.components::<VEVENT>().all(|event| {
            let floating = |name| {
                matches!(property(event, name), Ok(Some(line)) if {
                    let raw = line.raw_value_str();
                    raw.len() > 8 && !raw.ends_with('Z') && line.params.iter().all(
                        |param| !param.name.get().eq_ignore_ascii_case("TZID"),
                    )
                })
            };
            !floating("DTSTART")
                && !floating("DTEND")
                && matches!(property(event, "ORGANIZER"), Ok(None))
        })
    }

    pub fn is_recurring(&self) -> bool {
        self.0.components::<VEVENT>().any(|event| {
            ["RRULE", "RDATE", "RECURRENCE-ID"]
                .iter()
                .any(|name| recurrence::lines(event, name).next().is_some())
        })
    }

    pub fn series_description(
        &self,
        viewer: chrono_tz::Tz,
    ) -> Result<Option<serde_json::Value>, CodecError> {
        recurrence::master_description(&self.0, viewer)
    }

    pub fn portable(
        &self,
        viewer: chrono_tz::Tz,
    ) -> Result<Vec<crate::events::portable::Portable>, CodecError> {
        transfer::read(&self.0, viewer)
    }

    pub fn invitation(&self, addresses: &[String]) -> Option<serde_json::Value> {
        invitation::describe(&self.0, addresses)
    }

    pub fn parse(raw: &'a str) -> Result<Self, CodecError> {
        if raw.len() > MAX_RESOURCE_BYTES {
            return Err(CodecError::TooLarge);
        }

        if raw.contains('\0') {
            return Err(CodecError::InvalidResource);
        }

        if nested_too_deeply(raw) {
            return Err(CodecError::InvalidResource);
        }

        let tree = IcalCst::parse(raw).map_err(|_| CodecError::InvalidResource)?;

        let is_calendar = tree
            .begin
            .as_ref()
            .is_some_and(|line| line.raw_value_str().eq_ignore_ascii_case("VCALENDAR"));

        if !is_calendar || !valid_envelope(&tree) || tree.to_bytes() != raw.as_bytes() {
            return Err(CodecError::InvalidResource);
        }

        let mut versions = tree.items.iter().filter_map(|item| match item {
            IcalItem::Prop(line) if line.name.get().eq_ignore_ascii_case("VERSION") => {
                Some(line.raw_value_str())
            }
            _ => None,
        });

        if versions.next().as_deref() != Some("2.0") || versions.next().is_some() {
            return Err(CodecError::InvalidResource);
        }

        Ok(Self(tree))
    }

    pub fn serialize(&self) -> Vec<u8> {
        self.0.to_bytes()
    }

    pub fn single_event_input(&self) -> Result<EventInput, CodecError> {
        mapping::single_event(&self.0, None)
    }

    pub fn single_event_input_in(&self, viewer: chrono_tz::Tz) -> Result<EventInput, CodecError> {
        mapping::single_event(&self.0, Some(viewer))
    }
}

fn property<'a, 'b>(
    component: &'a IcalCst<'b>,
    name: &str,
) -> Result<Option<&'a IcalLine<'b>>, CodecError> {
    let mut matches = component.items.iter().filter_map(|item| match item {
        IcalItem::Prop(line) if line.name.get().eq_ignore_ascii_case(name) => Some(line),
        _ => None,
    });

    let first = matches.next();

    if matches.next().is_some() {
        return Err(CodecError::InvalidEvent);
    }

    Ok(first)
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod series_tests;
