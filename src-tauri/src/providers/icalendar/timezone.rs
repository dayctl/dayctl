mod definition;
pub(super) use definition::definition;
use definition::{MAX_OBSERVANCES, MAX_ONSETS};

use chrono::{DateTime, NaiveDateTime, TimeDelta, Utc};
use ical_wire::{
    component::vtimezone::VTIMEZONE,
    recur::IcalRecurDateTime,
    tree::cst::{IcalCst, IcalItem},
    tz::{IcalTz, IcalTzOffset},
};

use super::{CodecError, property};
use crate::providers::windows_zones;
use crate::recurrence::Zone;

pub(super) enum EventZone {
    Standard(Zone),
    Embedded(Box<IcalTz>),
}

impl EventZone {
    pub(super) fn local(&self, instant: DateTime<Utc>) -> Result<NaiveDateTime, CodecError> {
        let local = match self {
            Self::Standard(Zone::Utc) => instant.naive_utc(),
            Self::Standard(Zone::Named(zone)) => instant.with_timezone(zone).naive_local(),
            Self::Embedded(zone) => {
                let mut offsets: Vec<_> = zone
                    .observances
                    .iter()
                    .flat_map(|item| [item.from, item.to])
                    .collect();

                offsets.sort_unstable();
                offsets.dedup();

                for offset in offsets {
                    let Some(local) = instant
                        .naive_utc()
                        .checked_add_signed(TimeDelta::seconds(i64::from(offset)))
                    else {
                        continue;
                    };

                    if self.instant(local)? != instant {
                        continue;
                    }

                    let civil = IcalRecurDateTime::from_seconds(local.and_utc().timestamp());

                    if !matches!(zone.resolve(civil), IcalTzOffset::Gap { .. }) {
                        return Ok(local);
                    }
                }

                return Err(CodecError::UnsupportedEvent);
            }
            _ => return Err(CodecError::UnsupportedEvent),
        };

        if self.instant(local)? != instant {
            return Err(CodecError::UnsupportedEvent);
        }

        Ok(local)
    }

    pub(super) fn resolve(calendar: &IcalCst<'_>, tzid: &str) -> Result<Self, CodecError> {
        let found = Self::definition(calendar, tzid).and_then(|definition| {
            definition
                .map(|definition| Self::embedded(calendar, definition, tzid))
                .transpose()
        });
        if let Ok(Some(zone)) = found {
            return Ok(zone);
        }
        match windows_zones::zone(tzid) {
            Some(zone) => Ok(Self::Standard(Zone::Named(zone))),
            None => Err(found.err().unwrap_or(CodecError::UnsupportedEvent)),
        }
    }

    fn definition<'c, 'a>(
        calendar: &'c IcalCst<'a>,
        tzid: &str,
    ) -> Result<Option<&'c IcalCst<'a>>, CodecError> {
        let mut definition = None;

        for timezone in calendar.components::<VTIMEZONE>() {
            let id = property(timezone, "TZID")?.ok_or(CodecError::InvalidResource)?;

            if id.raw_value_str() == tzid && definition.replace(timezone).is_some() {
                return Err(CodecError::InvalidResource);
            }
        }

        Ok(definition)
    }

    fn embedded(
        calendar: &IcalCst<'_>,
        definition: &IcalCst<'_>,
        tzid: &str,
    ) -> Result<Self, CodecError> {
        let zone =
            IcalTz::of_calendar(&calendar.decode(), tzid).ok_or(CodecError::InvalidResource)?;

        let components = definition
            .items
            .iter()
            .filter(|item| matches!(item, IcalItem::Component(_)))
            .count();

        if components == 0 || components > MAX_OBSERVANCES || zone.observances.len() != components {
            return Err(CodecError::InvalidResource);
        }

        Ok(Self::Embedded(Box::new(zone)))
    }

    pub(super) fn instant(&self, local: NaiveDateTime) -> Result<DateTime<Utc>, CodecError> {
        let Self::Embedded(zone) = self else {
            return match self {
                Self::Standard(zone) => Ok(zone.instant(local, chrono_tz::UTC)),
                _ => unreachable!(),
            };
        };

        let civil = IcalRecurDateTime::from_seconds(local.and_utc().timestamp());

        if !(1900..=2199).contains(&civil.year) {
            return Err(CodecError::UnsupportedEvent);
        }

        let mut count = 0;

        for observance in &zone.observances {
            let mut onsets = observance.walk().peekable();

            if onsets.peek().is_none() {
                return Err(CodecError::InvalidResource);
            }

            count += onsets
                .take(MAX_ONSETS + 1)
                .take_while(|onset| onset.year <= civil.year)
                .count();

            if count > MAX_ONSETS {
                return Err(CodecError::UnsupportedEvent);
            }
        }

        let instant = zone.resolve(civil).literal_instant(civil);

        if zone.until.is_some_and(|until| instant >= until) {
            return Err(CodecError::UnsupportedEvent);
        }

        DateTime::from_timestamp(instant, 0).ok_or(CodecError::InvalidEvent)
    }
}
