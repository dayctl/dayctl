use super::super::mapping::event_input;
use super::super::recurrence::{Series, cancelled, lines, split};
use super::super::writer::{utc_value, write_raw, write_text};
use super::super::{CodecError, property};
use super::{LOCAL, Result, absolute_until, content, guests};
use crate::events::portable::{Portable, PortableContent};
use crate::events::series::{Details, Override, SeriesException, SeriesInput};
use crate::recurrence::{self, Schedule, Zone};
use chrono::NaiveDateTime;
use chrono_tz::Tz;
use ical_wire::tree::cst::IcalCst;
use std::collections::BTreeSet;

pub fn read(calendar: &IcalCst<'_>, viewer: Tz) -> Result<Vec<Portable>> {
    let (master, overrides) = split(calendar)?;
    let uid = |event: &IcalCst<'_>| {
        property(event, "UID")?
            .map(|line| line.raw_value_str().into_owned())
            .ok_or(CodecError::InvalidEvent)
    };
    let Some(master) = master else {
        return overrides
            .into_iter()
            .filter(|(event, _)| !matches!(cancelled(event), Ok(true)))
            .map(|(event, line)| {
                Ok(Portable {
                    uid: format!("{}#{}", uid(event)?, line.raw_value_str()),
                    content: PortableContent::Event(event_input(calendar, event, Some(viewer))?),
                    guests: guests(event),
                })
            })
            .collect();
    };
    if cancelled(master)? {
        return Ok(Vec::new());
    }
    if lines(master, "EXRULE").next().is_some() {
        return Err(CodecError::UnsupportedEvent);
    }
    let repeats = !overrides.is_empty()
        || ["RRULE", "RDATE"]
            .iter()
            .any(|name| lines(master, name).next().is_some());
    if !repeats {
        return Ok(vec![Portable {
            uid: uid(master)?,
            content: PortableContent::Event(event_input(calendar, master, Some(viewer))?),
            guests: guests(master),
        }]);
    }

    let series = Series::of(calendar, master, viewer)?;
    let Override { details, schedule } = content(calendar, master, viewer)?;
    let mut recurrence = series.set(master)?;
    if let Some(rule) = &mut recurrence.rule {
        *rule = absolute_until(rule, &schedule)?;
    }
    let mut exceptions = Vec::new();
    for (event, line) in overrides {
        let position = series.position(line, &line.raw_value_str())?;
        let known = recurrence::contains(&schedule, &recurrence, &BTreeSet::from([position]))
            .map_err(|_| CodecError::UnsupportedEvent)?;
        let replacement = match cancelled(event)? {
            true if !known => continue,
            true => None,
            false => Some(content(calendar, event, viewer)?),
        };
        if !known {
            recurrence.exdates.retain(|date| *date != position);
            recurrence.rdates.push(position);
        }
        exceptions.push(SeriesException {
            position,
            replacement,
        });
    }
    let recurrence =
        recurrence::validate(&schedule, &recurrence).map_err(|_| CodecError::UnsupportedEvent)?;
    Ok(vec![Portable {
        uid: uid(master)?,
        guests: guests(master),
        content: PortableContent::Series(
            Box::new(SeriesInput {
                details,
                schedule,
                recurrence,
            }),
            exceptions,
        ),
    }])
}

pub(super) fn moment(name: &str, schedule: &Schedule, local: NaiveDateTime) -> Result<String> {
    Ok(match schedule {
        Schedule::AllDay { .. } => format!("{name};VALUE=DATE:{}", local.format("%Y%m%d")),
        Schedule::Timed { zone, .. } => match zone {
            Zone::Floating => format!("{name}:{}", local.format(LOCAL)),
            Zone::Utc => format!("{name}:{}", utc_value(local.and_utc())?),
            Zone::Named(zone) => {
                format!("{name};TZID={}:{}", zone.name(), local.format(LOCAL))
            }
        },
    })
}

pub(super) fn describe(
    event: &mut IcalCst<'_>,
    uid: &str,
    details: &Details,
    stamp: &str,
) -> Result<()> {
    write_text(event, "UID", uid)?;
    write_raw(event, &format!("DTSTAMP:{stamp}"))?;
    write_text(event, "SUMMARY", &details.title)?;
    for (name, value) in [
        ("DESCRIPTION", &details.description),
        ("LOCATION", &details.location),
    ] {
        if let Some(value) = value {
            write_text(event, name, value)?;
        }
    }
    Ok(())
}

pub(super) fn times(event: &mut IcalCst<'_>, schedule: &Schedule) -> Result<()> {
    let start = schedule.position();
    let end = match schedule {
        Schedule::AllDay { .. } => start + schedule.duration(),
        Schedule::Timed { zone, .. } => zone.local(
            zone.instant(start, chrono_tz::UTC) + schedule.duration(),
            chrono_tz::UTC,
        ),
    };
    write_raw(event, &moment("DTSTART", schedule, start)?)?;
    write_raw(event, &moment("DTEND", schedule, end)?)
}
