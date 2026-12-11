use chrono::{DateTime, Datelike, NaiveDate, NaiveDateTime, Offset, TimeDelta, TimeZone, Utc};
use chrono_tz::Tz;

use super::model::{Error, Limits, Result};

const YEARS: std::ops::RangeInclusive<i32> = 1900..=2199;
const MAX_DURATION_DAYS: u32 = 366;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Zone {
    Floating,
    Utc,
    Named(Tz),
}

impl Zone {
    pub fn named(name: &str) -> Result<Self> {
        name.parse()
            .map(Self::Named)
            .map_err(|_| Error::Unsupported("Unsupported time zone."))
    }

    pub fn exists(self, local: NaiveDateTime) -> bool {
        match self {
            Self::Floating | Self::Utc => true,
            Self::Named(zone) => zone.from_local_datetime(&local).earliest().is_some(),
        }
    }

    pub fn instant(self, local: NaiveDateTime, viewer: Tz) -> DateTime<Utc> {
        match self {
            Self::Floating => resolve(viewer, local),
            Self::Utc => local.and_utc(),
            Self::Named(zone) => resolve(zone, local),
        }
    }

    pub fn local(self, instant: DateTime<Utc>, viewer: Tz) -> NaiveDateTime {
        match self {
            Self::Floating => instant.with_timezone(&viewer).naive_local(),
            Self::Utc => instant.naive_utc(),
            Self::Named(zone) => instant.with_timezone(&zone).naive_local(),
        }
    }
}

fn resolve(zone: Tz, local: NaiveDateTime) -> DateTime<Utc> {
    match zone.from_local_datetime(&local).earliest() {
        Some(instant) => instant.to_utc(),
        None => {
            let before_gap = zone.offset_from_utc_datetime(&(local - TimeDelta::days(1)));
            (local - TimeDelta::seconds(before_gap.fix().local_minus_utc().into())).and_utc()
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Schedule {
    AllDay {
        start: NaiveDate,
        days: u32,
    },
    Timed {
        start: NaiveDateTime,
        zone: Zone,
        seconds: u32,
    },
}

impl Schedule {
    pub fn validate(&self) -> Result<()> {
        let valid = match *self {
            Self::AllDay { days, .. } => (1..=MAX_DURATION_DAYS).contains(&days),
            Self::Timed { start, seconds, .. } => {
                (1..=MAX_DURATION_DAYS * 86_400).contains(&seconds)
                    && start.and_utc().timestamp_subsec_nanos() == 0
            }
        };
        if !valid || !YEARS.contains(&self.position().year()) {
            return Err(Error::Invalid("Invalid series start or duration."));
        }
        Ok(())
    }

    pub fn position(&self) -> NaiveDateTime {
        match *self {
            Self::AllDay { start, .. } => start.and_time(Default::default()),
            Self::Timed { start, .. } => start,
        }
    }

    pub fn at(&self, position: NaiveDateTime) -> Self {
        match *self {
            Self::AllDay { days, .. } => Self::AllDay {
                start: position.date(),
                days,
            },
            Self::Timed { zone, seconds, .. } => Self::Timed {
                start: position,
                zone,
                seconds,
            },
        }
    }

    pub fn duration(&self) -> TimeDelta {
        match *self {
            Self::AllDay { days, .. } => TimeDelta::days(days.into()),
            Self::Timed { seconds, .. } => TimeDelta::seconds(seconds.into()),
        }
    }

    pub fn bounds(&self, viewer: Tz) -> (DateTime<Utc>, DateTime<Utc>) {
        match *self {
            Self::AllDay { .. } => (
                resolve(viewer, self.position()),
                resolve(viewer, self.position() + self.duration()),
            ),
            Self::Timed { start, zone, .. } => {
                let start = zone.instant(start, viewer);
                (start, start + self.duration())
            }
        }
    }

    pub fn intersects(&self, window: &Window) -> bool {
        match *self {
            Self::AllDay { start, .. } => {
                let (first, end) = window.dates();
                start < end && (self.position() + self.duration()).date() > first
            }
            Self::Timed { .. } => {
                let (start, end) = self.bounds(window.viewer);
                start < window.end && end > window.start
            }
        }
    }

    pub fn format_position(&self, position: NaiveDateTime) -> String {
        let format = match self {
            Self::AllDay { .. } => "%Y%m%d",
            Self::Timed { .. } => "%Y%m%dT%H%M%S",
        };
        position.format(format).to_string()
    }

    pub fn parse_position(&self, text: &str) -> Result<NaiveDateTime> {
        match self {
            Self::AllDay { .. } => NaiveDate::parse_from_str(text, "%Y%m%d")
                .map(|date| date.and_time(Default::default())),
            Self::Timed { .. } => NaiveDateTime::parse_from_str(text, "%Y%m%dT%H%M%S"),
        }
        .ok()
        .filter(|position| self.format_position(*position) == text)
        .ok_or(Error::Invalid("Invalid occurrence position."))
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Window {
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub viewer: Tz,
}

impl Window {
    pub fn validate(&self, limits: &Limits) -> Result<()> {
        if self.end <= self.start
            || !YEARS.contains(&self.start.year())
            || !YEARS.contains(&self.end.year())
        {
            return Err(Error::Invalid("Invalid date range."));
        }
        if self.end - self.start > TimeDelta::days(limits.max_range_days) {
            return Err(Error::Limit("The requested date range is too large."));
        }
        Ok(())
    }

    pub fn dates(&self) -> (NaiveDate, NaiveDate) {
        let local = |instant: DateTime<Utc>| instant.with_timezone(&self.viewer).naive_local();
        let last = (local(self.end) - TimeDelta::nanoseconds(1)).date();
        (local(self.start).date(), last + TimeDelta::days(1))
    }
}
