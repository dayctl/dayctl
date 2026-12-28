use super::super::datetime::{EventDate, parse_duration};
use super::super::{CodecError, mapping::event_input, property, timezone::EventZone};
use super::{INSTANT, Result, instant, lines, tzid};
use crate::recurrence::{self, Limits, Recurrence, Schedule, Zone};
use chrono::{NaiveDateTime, TimeDelta};
use chrono_tz::Tz;
use ical_wire::tree::{cst::IcalCst, line::IcalLine};

pub struct Series<'c, 'a> {
    calendar: &'c IcalCst<'a>,
    viewer: Tz,
    pub tzid: Option<String>,
    pub zone: Option<EventZone>,
    pub schedule: Schedule,
    days: i64,
    length: TimeDelta,
}

impl<'c, 'a> Series<'c, 'a> {
    pub fn of(calendar: &'c IcalCst<'a>, master: &IcalCst<'a>, viewer: Tz) -> Result<Self> {
        let input = event_input(calendar, master, Some(viewer))?;
        let start = property(master, "DTSTART")?.ok_or(CodecError::InvalidEvent)?;
        let mut days = 0;
        let mut length = TimeDelta::zero();
        let (schedule, zone) =
            match EventDate::parse_value(calendar, start, &start.raw_value_str(), Some(viewer))? {
                EventDate::Date(first) => {
                    let end = input
                        .ends_at
                        .parse()
                        .map_err(|_| CodecError::InvalidEvent)?;
                    let length = first.signed_duration_since(end).num_days().unsigned_abs();
                    let length = u32::try_from(length).map_err(|_| CodecError::UnsupportedEvent)?;

                    (
                        Schedule::AllDay {
                            start: first,
                            days: length,
                        },
                        None,
                    )
                }
                EventDate::Timed { local, zone } => {
                    let seconds = match property(master, "DURATION")? {
                        Some(line) => {
                            let (nominal, seconds) = parse_duration(line, false)?;
                            days = nominal;
                            seconds
                        }
                        None => {
                            (instant(&input.ends_at)? - instant(&input.starts_at)?).num_seconds()
                        }
                    };

                    length = TimeDelta::seconds(seconds);
                    let span = days * 86_400 + seconds;

                    (
                        Schedule::Timed {
                            start: local,
                            zone: Zone::Floating,
                            seconds: u32::try_from(span.max(1))
                                .map_err(|_| CodecError::UnsupportedEvent)?,
                        },
                        Some(zone),
                    )
                }
            };

        Ok(Self {
            calendar,
            viewer,
            tzid: tzid(start),
            zone,
            schedule,
            days,
            length,
        })
    }

    pub fn range(&self, position: NaiveDateTime) -> Result<(String, String)> {
        let Some(zone) = &self.zone else {
            return Ok((
                position.date().to_string(),
                (position + self.schedule.duration()).date().to_string(),
            ));
        };
        let nominal = position
            .checked_add_signed(TimeDelta::days(self.days))
            .ok_or(CodecError::InvalidEvent)?;
        let end = zone
            .instant(nominal)?
            .checked_add_signed(self.length)
            .ok_or(CodecError::InvalidEvent)?;

        Ok((
            zone.instant(position)?.format(INSTANT).to_string(),
            end.format(INSTANT).to_string(),
        ))
    }

    pub fn position(&self, line: &IcalLine<'_>, raw: &str) -> Result<NaiveDateTime> {
        let value = EventDate::parse_value(self.calendar, line, raw, Some(self.viewer))?;

        match (value, &self.zone) {
            (EventDate::Date(date), None) => Ok(date.and_time(Default::default())),
            (EventDate::Timed { local, zone }, Some(master)) => {
                if !raw.ends_with('Z') && tzid(line) == self.tzid {
                    Ok(local)
                } else {
                    master.local(zone.instant(local)?)
                }
            }
            _ => Err(CodecError::UnsupportedEvent),
        }
    }

    pub fn set(&self, master: &IcalCst<'_>) -> Result<Recurrence> {
        let mut set = Recurrence {
            rule: property(master, "RRULE")?
                .map(|line| self.until(&line.raw_value_str()))
                .transpose()?,
            ..Recurrence::default()
        };
        let limit = Limits::default().max_dates;

        for (name, dates) in [("RDATE", &mut set.rdates), ("EXDATE", &mut set.exdates)] {
            for line in lines(master, name) {
                for value in line.raw_value_str().split(',') {
                    if dates.len() >= limit {
                        return Err(CodecError::TooLarge);
                    }
                    dates.push(self.position(line, value)?);
                }
            }
        }
        if set.rule.is_none() && set.rdates.is_empty() {
            set.rdates.push(self.schedule.position());
        }

        recurrence::validate(&self.schedule, &set).map_err(|_| CodecError::UnsupportedEvent)
    }

    fn until(&self, rule: &str) -> Result<String> {
        rule.split(';')
            .filter(|part| !part.is_empty())
            .map(|part| {
                let Some(value) = part.strip_prefix("UNTIL=") else {
                    return Ok(part.to_owned());
                };
                let Some(zone) = &self.zone else {
                    return Ok(format!("UNTIL={}", value.get(..8).unwrap_or(value)));
                };
                if value.len() == 8 {
                    return Ok(format!("UNTIL={value}T235959"));
                }
                let Some(value) = value.strip_suffix('Z') else {
                    return Ok(part.to_owned());
                };
                let instant = NaiveDateTime::parse_from_str(value, "%Y%m%dT%H%M%S")
                    .map_err(|_| CodecError::InvalidEvent)?
                    .and_utc();

                Ok(format!(
                    "UNTIL={}",
                    zone.local(instant)?.format("%Y%m%dT%H%M%S")
                ))
            })
            .collect::<Result<Vec<_>>>()
            .map(|parts| parts.join(";"))
    }
}
