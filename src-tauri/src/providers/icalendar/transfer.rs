mod reading;
pub(super) use reading::read;

mod writing;
pub use writing::export;

use chrono::{NaiveDateTime, TimeDelta};
use chrono_tz::Tz;
use ical_wire::tree::cst::IcalCst;

use super::CodecError;
use super::mapping::event_input;
use super::recurrence::{Series, lines};
use super::timezone::EventZone;
use super::writer::utc_value;
use crate::events::series::{Details, Override};
use crate::providers::windows_zones;
use crate::recurrence::{Schedule, Zone};

type Result<T> = std::result::Result<T, CodecError>;

const LOCAL: &str = "%Y%m%dT%H%M%S";

fn guests(event: &IcalCst<'_>) -> bool {
    lines(event, "ATTENDEE").next().is_some()
}

fn content(calendar: &IcalCst<'_>, event: &IcalCst<'_>, viewer: Tz) -> Result<Override> {
    let input = event_input(calendar, event, Some(viewer))?;
    let schedule = Series::of(calendar, event, viewer)?.zoned()?;
    Ok(Override {
        details: Details {
            title: input.title,
            location: input.location,
            description: input.description,
        },
        schedule,
    })
}

impl Series<'_, '_> {
    fn zoned(&self) -> Result<Schedule> {
        let Schedule::Timed { start, seconds, .. } = self.schedule else {
            return Ok(self.schedule);
        };
        let zone = match &self.zone {
            Some(EventZone::Standard(zone)) => *zone,
            Some(embedded) => {
                let zone = self
                    .tzid
                    .as_deref()
                    .and_then(windows_zones::zone)
                    .ok_or(CodecError::UnsupportedEvent)?;
                let named = Zone::Named(zone);
                for months in 0..12 {
                    let local = start + TimeDelta::days(31 * months);
                    if embedded.instant(local)? != named.instant(local, chrono_tz::UTC) {
                        return Err(CodecError::UnsupportedEvent);
                    }
                }
                named
            }
            None => return Err(CodecError::UnsupportedEvent),
        };
        Ok(Schedule::Timed {
            start,
            zone,
            seconds,
        })
    }
}

fn absolute_until(rule: &str, schedule: &Schedule) -> Result<String> {
    let Schedule::Timed { zone, .. } = schedule else {
        return Ok(rule.to_owned());
    };
    rule.split(';')
        .map(|part| match part.strip_prefix("UNTIL=") {
            Some(local) => NaiveDateTime::parse_from_str(local, LOCAL)
                .map_err(|_| CodecError::InvalidEvent)
                .and_then(|local| utc_value(zone.instant(local, chrono_tz::UTC)))
                .map(|until| format!("UNTIL={until}")),
            None => Ok(part.to_owned()),
        })
        .collect::<Result<Vec<_>>>()
        .map(|parts| parts.join(";"))
}
