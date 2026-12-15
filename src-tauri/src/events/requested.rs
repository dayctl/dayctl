use chrono::{DateTime, NaiveDate, Utc};
use chrono_tz::Tz;

use crate::database::{Error, Result};
use crate::recurrence::{Schedule, Zone};

const DATE: &str = "%Y-%m-%d";
const MAX_ZONE_LENGTH: usize = 64;

#[derive(Clone, Copy, Debug)]
pub enum Requested {
    AllDay {
        start: NaiveDate,
        days: u32,
    },
    Timed {
        start: DateTime<Utc>,
        seconds: u32,
        viewer: Tz,
    },
}

impl Requested {
    pub fn schedule(self) -> Schedule {
        match self {
            Self::AllDay { start, days } => Schedule::AllDay { start, days },
            Self::Timed {
                start,
                seconds,
                viewer,
            } => Schedule::Timed {
                start: start.with_timezone(&viewer).naive_local(),
                zone: Zone::Named(viewer),
                seconds,
            },
        }
    }

    pub fn parse(all_day: bool, starts_at: &str, ends_at: &str, time_zone: &str) -> Result<Self> {
        let invalid = || Error::Invalid("Invalid event date or time.");
        if all_day {
            let date = |text: &str| {
                NaiveDate::parse_from_str(text, DATE)
                    .ok()
                    .filter(|parsed| parsed.format(DATE).to_string() == text)
            };
            let (Some(start), Some(end)) = (date(starts_at), date(ends_at)) else {
                return Err(invalid());
            };
            let days = u32::try_from((end - start).num_days()).map_err(|_| invalid())?;
            return Ok(Self::AllDay { start, days });
        }
        if time_zone.len() > MAX_ZONE_LENGTH {
            return Err(Error::Invalid("Unsupported time zone."));
        }
        let Zone::Named(viewer) = Zone::named(time_zone)? else {
            return Err(Error::Invalid("Unsupported time zone."));
        };
        let start = DateTime::parse_from_rfc3339(starts_at).map_err(|_| invalid())?;
        let end = DateTime::parse_from_rfc3339(ends_at).map_err(|_| invalid())?;
        let seconds = u32::try_from((end - start).num_seconds()).map_err(|_| invalid())?;
        Ok(Self::Timed {
            start: start.to_utc(),
            seconds,
            viewer,
        })
    }
}
