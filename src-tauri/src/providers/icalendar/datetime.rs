mod duration;
pub(super) use duration::parse_duration;

use super::{CodecError, property, timezone::EventZone};
use crate::recurrence::Zone;
use chrono::{NaiveDate, NaiveDateTime, TimeDelta, Timelike};
use chrono_tz::Tz;
use ical_wire::tree::{cst::IcalCst, line::IcalLine};

type Result<T> = std::result::Result<T, CodecError>;

pub(super) enum EventDate {
    Date(NaiveDate),
    Timed {
        local: NaiveDateTime,
        zone: EventZone,
    },
}

impl EventDate {
    fn parse(calendar: &IcalCst<'_>, line: &IcalLine<'_>, viewer: Option<Tz>) -> Result<Self> {
        Self::parse_value(calendar, line, &line.raw_value_str(), viewer)
    }

    pub(super) fn parse_value(
        calendar: &IcalCst<'_>,
        line: &IcalLine<'_>,
        raw: &str,
        viewer: Option<Tz>,
    ) -> Result<Self> {
        let mut value_type = None;
        let mut tzid = None;

        for param in &line.params {
            let slot = match param.name.get().to_ascii_uppercase().as_str() {
                "VALUE" => &mut value_type,
                "TZID" => &mut tzid,
                "RANGE" => return Err(CodecError::UnsupportedEvent),
                _ => continue,
            };
            let [value] = param.values.as_slice() else {
                return Err(CodecError::InvalidEvent);
            };

            if slot.replace(value.get().trim_matches('"')).is_some() {
                return Err(CodecError::InvalidEvent);
            }
        }

        let date_only = raw.len() == 8 && raw.bytes().all(|byte| byte.is_ascii_digit());
        if value_type.map_or(date_only, |value| value.eq_ignore_ascii_case("DATE")) {
            if raw.len() != 8 {
                return Err(CodecError::InvalidEvent);
            }

            return NaiveDate::parse_from_str(raw, "%Y%m%d")
                .ok()
                .filter(|date| date.format("%Y%m%d").to_string() == raw)
                .map(Self::Date)
                .ok_or(CodecError::InvalidEvent);
        }

        if value_type.is_some_and(|value| !value.eq_ignore_ascii_case("DATE-TIME")) {
            return Err(CodecError::UnsupportedEvent);
        }

        let (value, zone) = if let Some(value) = raw.strip_suffix('Z') {
            (value, EventZone::Standard(Zone::Utc))
        } else if let Some(tzid) = tzid {
            (raw, EventZone::resolve(calendar, tzid)?)
        } else {
            let viewer = viewer.ok_or(CodecError::UnsupportedEvent)?;

            (raw, EventZone::Standard(Zone::Named(viewer)))
        };

        let local = NaiveDateTime::parse_from_str(value, "%Y%m%dT%H%M%S")
            .ok()
            .filter(|date| {
                value.len() == 15
                    && date.nanosecond() == 0
                    && date.format("%Y%m%dT%H%M%S").to_string() == value
            })
            .ok_or(CodecError::InvalidEvent)?;

        Ok(Self::Timed { local, zone })
    }

    fn all_day(&self) -> bool {
        matches!(self, Self::Date(_))
    }

    fn project(&self, days: i64, seconds: i64) -> Result<String> {
        let days = TimeDelta::try_days(days).ok_or(CodecError::InvalidEvent)?;

        match self {
            Self::Date(date) if seconds == 0 => date
                .checked_add_signed(days)
                .map(|date| date.format("%Y-%m-%d").to_string())
                .ok_or(CodecError::InvalidEvent),

            Self::Date(_) => Err(CodecError::InvalidEvent),

            Self::Timed { local, zone } => {
                let local = local
                    .checked_add_signed(days)
                    .ok_or(CodecError::InvalidEvent)?;

                let seconds = TimeDelta::try_seconds(seconds).ok_or(CodecError::InvalidEvent)?;

                zone.instant(local)?
                    .checked_add_signed(seconds)
                    .map(|date| date.format("%Y-%m-%dT%H:%M:%S.000Z").to_string())
                    .ok_or(CodecError::InvalidEvent)
            }
        }
    }
}

pub(super) fn read_range(
    calendar: &IcalCst<'_>,
    event: &IcalCst<'_>,
    viewer: Option<Tz>,
) -> Result<(bool, String, String)> {
    let start = EventDate::parse(
        calendar,
        property(event, "DTSTART")?.ok_or(CodecError::InvalidEvent)?,
        viewer,
    )?;

    let all_day = start.all_day();

    let end = match (property(event, "DTEND")?, property(event, "DURATION")?) {
        (Some(line), None) => {
            let end = EventDate::parse(calendar, line, viewer)?;

            if all_day != end.all_day() {
                return Err(CodecError::InvalidEvent);
            }

            let end = end.project(0, 0)?;
            if all_day && end == start.project(0, 0)? {
                start.project(1, 0)?
            } else {
                end
            }
        }
        (None, Some(line)) => {
            let (days, seconds) = parse_duration(line, all_day)?;
            start.project(days, seconds)?
        }
        (None, None) => start.project(i64::from(all_day), 0)?,
        (Some(_), Some(_)) => return Err(CodecError::InvalidEvent),
    };

    Ok((all_day, start.project(0, 0)?, end))
}
