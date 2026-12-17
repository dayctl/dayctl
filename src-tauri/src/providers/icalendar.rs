use super::mutation::EventChange;
use crate::events::model::EventInput;
use chrono::{DateTime, Utc};
use ical_wire::tree::line::IcalLine;
use ical_wire::{
    component::vevent::VEVENT,
    tree::cst::{IcalCst, IcalItem},
};

mod datetime;
mod mapping;
mod recurrence;
mod series;
mod timezone;
mod writer;

pub use recurrence::Instance;
pub use writer::create_event;

const MAX_RESOURCE_BYTES: usize = 4 * 1024 * 1024;
const MAX_DEPTH: usize = 8;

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

    pub fn edit_occurrence(
        &self,
        day: &str,
        viewer: chrono_tz::Tz,
        change: &EventChange,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::edit_occurrence(&self.0, day, viewer, change, stamp).map(Self)
    }

    pub fn remove_occurrence(
        &self,
        day: &str,
        viewer: chrono_tz::Tz,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::remove_occurrence(&self.0, day, viewer, stamp).map(Self)
    }

    pub fn edit_series(
        &self,
        viewer: chrono_tz::Tz,
        change: &EventChange,
        previous_starts_at: &str,
        rules: Option<&[String]>,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        series::edit_series(&self.0, viewer, change, previous_starts_at, rules, stamp).map(Self)
    }

    pub fn edit_event(
        &self,
        change: &EventChange,
        stamp: DateTime<Utc>,
    ) -> Result<Self, CodecError> {
        writer::edit_event(&self.0, change, stamp).map(Self)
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

fn nested_too_deeply(raw: &str) -> bool {
    let unfolded = raw
        .replace("\r\n ", "")
        .replace("\r\n\t", "")
        .replace("\n ", "")
        .replace("\n\t", "");
    let mut depth = 0_usize;

    unfolded.split(['\r', '\n']).any(|line| {
        let name = line.split([':', ';']).next().unwrap_or_default().trim();
        if name.eq_ignore_ascii_case("BEGIN") {
            depth += 1;
        } else if name.eq_ignore_ascii_case("END") {
            depth = depth.saturating_sub(1);
        }
        depth > MAX_DEPTH
    })
}

fn valid_envelope(tree: &IcalCst<'_>) -> bool {
    let (Some(begin), Some(end)) = (&tree.begin, &tree.end) else {
        return false;
    };

    begin.params.is_empty()
        && end.params.is_empty()
        && begin
            .raw_value_str()
            .eq_ignore_ascii_case(&end.raw_value_str())
        && tree.items.iter().all(|item| match item {
            IcalItem::Component(child) => valid_envelope(child),
            IcalItem::Prop(line) => {
                !line.name.get().eq_ignore_ascii_case("BEGIN")
                    && !line.name.get().eq_ignore_ascii_case("END")
            }
            IcalItem::Opaque(_) => false,
        })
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
#[path = "icalendar_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "icalendar_series_tests.rs"]
mod series_tests;
