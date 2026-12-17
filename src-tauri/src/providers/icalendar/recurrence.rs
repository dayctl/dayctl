use chrono::{DateTime, NaiveDateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use ical_wire::{
    component::vevent::VEVENT,
    tree::{
        cst::{IcalCst, IcalItem},
        line::IcalLine,
    },
};
use serde_json::{Value, json};
use std::collections::HashSet;

use super::datetime::{EventDate, parse_duration};
use super::{CodecError, mapping::event_input, property, timezone::EventZone};
use crate::events::model::EventInput;
use crate::recurrence::{self, Limits, Recurrence, Schedule, Window, Zone};

type Result<T> = std::result::Result<T, CodecError>;

const DAY: &str = "%Y%m%d";
pub(super) const INSTANT: &str = "%Y-%m-%dT%H:%M:%S.000Z";

pub struct Instance {
    pub position: Option<String>,
    pub original: String,
    pub input: EventInput,
}

pub(super) struct Series<'c, 'a> {
    calendar: &'c IcalCst<'a>,
    viewer: Tz,
    pub(super) tzid: Option<String>,
    pub(super) zone: Option<EventZone>,
    pub(super) schedule: Schedule,
    days: i64,
    length: TimeDelta,
}

impl<'c, 'a> Series<'c, 'a> {
    pub(super) fn of(calendar: &'c IcalCst<'a>, master: &IcalCst<'a>, viewer: Tz) -> Result<Self> {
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

    pub(super) fn range(&self, position: NaiveDateTime) -> Result<(String, String)> {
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

    pub(super) fn position(&self, line: &IcalLine<'_>, raw: &str) -> Result<NaiveDateTime> {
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

    fn set(&self, master: &IcalCst<'_>) -> Result<Recurrence> {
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
        let Some(zone) = &self.zone else {
            return Ok(rule.to_owned());
        };

        rule.split(';')
            .map(|part| {
                let Some(value) = part
                    .strip_prefix("UNTIL=")
                    .and_then(|value| value.strip_suffix('Z'))
                else {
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

pub(super) fn tzid(line: &IcalLine<'_>) -> Option<String> {
    line.params
        .iter()
        .find(|param| param.name.get().eq_ignore_ascii_case("TZID"))
        .and_then(|param| param.values.first())
        .map(|value| value.get().trim_matches('"').to_owned())
}

pub(super) fn instant(value: &str) -> Result<DateTime<Utc>> {
    value.parse().map_err(|_| CodecError::InvalidEvent)
}

pub(super) fn lines<'c, 'a>(
    event: &'c IcalCst<'a>,
    name: &'static str,
) -> impl Iterator<Item = &'c IcalLine<'a>> {
    event.items.iter().filter_map(move |item| match item {
        IcalItem::Prop(line) if line.name.get().eq_ignore_ascii_case(name) => Some(line),
        _ => None,
    })
}

fn cancelled(event: &IcalCst<'_>) -> Result<bool> {
    Ok(property(event, "STATUS")?
        .is_some_and(|line| line.raw_value_str().eq_ignore_ascii_case("CANCELLED")))
}

pub(super) type Overrides<'c, 'a> = Vec<(&'c IcalCst<'a>, &'c IcalLine<'a>)>;

pub(super) fn split<'c, 'a>(
    calendar: &'c IcalCst<'a>,
) -> Result<(Option<&'c IcalCst<'a>>, Overrides<'c, 'a>)> {
    let mut master = None;
    let mut overrides = Vec::new();
    let mut uid = None;

    for event in calendar.components::<VEVENT>() {
        let id = property(event, "UID")?
            .ok_or(CodecError::InvalidEvent)?
            .raw_value_str()
            .into_owned();
        if uid.get_or_insert_with(|| id.clone()) != &id {
            return Err(CodecError::InvalidResource);
        }
        match property(event, "RECURRENCE-ID")? {
            Some(line) => overrides.push((event, line)),
            None if master.replace(event).is_some() => return Err(CodecError::InvalidEvent),
            None => (),
        }
    }

    Ok((master, overrides))
}

fn original(
    input: &EventInput,
    series: Option<(&Series<'_, '_>, NaiveDateTime)>,
) -> Result<String> {
    Ok(match series {
        Some((series, position)) => series.range(position)?.0,
        None => input.starts_at.clone(),
    })
}

pub(super) fn instances(
    calendar: &IcalCst<'_>,
    viewer: Tz,
    window: (DateTime<Utc>, DateTime<Utc>),
) -> Result<Vec<Instance>> {
    let (master, overrides) = split(calendar)?;

    let Some(master) = master else {
        let mut found = Vec::new();
        for (event, line) in overrides {
            if !cancelled(event)? {
                let input = event_input(calendar, event, Some(viewer))?;
                found.push(Instance {
                    position: Some(line.raw_value_str().chars().take(8).collect()),
                    original: original(&input, None)?,
                    input,
                });
            }
        }
        return Ok(found);
    };

    if cancelled(master)? {
        return Ok(Vec::new());
    }
    if lines(master, "EXRULE").next().is_some() {
        return Err(CodecError::UnsupportedEvent);
    }

    let input = event_input(calendar, master, Some(viewer))?;
    let rule = property(master, "RRULE")?.map(IcalLine::raw_value_str);

    if rule.is_none() && overrides.is_empty() && lines(master, "RDATE").next().is_none() {
        return Ok(vec![Instance {
            position: None,
            original: input.starts_at.clone(),
            input,
        }]);
    }

    let series = Series::of(calendar, master, viewer)?;
    let schedule = series.schedule;
    let mut recurrence = series.set(master)?;

    let mut found = Vec::new();
    let mut replaced = Vec::new();

    for (event, line) in overrides {
        let position = series.position(line, &line.raw_value_str())?;
        replaced.push(position);
        if !cancelled(event)? {
            let input = event_input(calendar, event, Some(viewer))?;
            found.push(Instance {
                position: Some(position.format(DAY).to_string()),
                original: original(&input, Some((&series, position)))?,
                input,
            });
        }
    }

    recurrence.exdates.extend(replaced);

    let window = Window {
        start: window.0,
        end: window.1,
        viewer: chrono_tz::UTC,
    };
    let occurrences = recurrence::expand(&schedule, &recurrence, &[], &window, &Limits::default())
        .map_err(|_| CodecError::UnsupportedEvent)?;

    for occurrence in occurrences {
        let position = occurrence.position;
        let mut item = input.clone();
        (item.starts_at, item.ends_at) = series.range(position)?;

        found.push(Instance {
            position: Some(position.format(DAY).to_string()),
            original: item.starts_at.clone(),
            input: item,
        });
    }

    let mut days = HashSet::new();
    if !found.iter().all(|item| days.insert(item.position.clone())) {
        return Err(CodecError::UnsupportedEvent);
    }

    Ok(found)
}

pub(super) fn strays(calendar: &IcalCst<'_>, viewer: Tz) -> Result<bool> {
    let (Some(master), overrides) = split(calendar)? else {
        return Ok(false);
    };
    let series = Series::of(calendar, master, viewer)?;
    let mut set = series.set(master)?;
    set.exdates.clear();

    for (event, line) in overrides {
        if cancelled(event)? {
            continue;
        }
        let position = series.position(line, &line.raw_value_str())?;
        let window = Window {
            start: position.and_utc() - TimeDelta::days(2),
            end: position.and_utc() + TimeDelta::days(2),
            viewer: chrono_tz::UTC,
        };
        let found = recurrence::expand(&series.schedule, &set, &[], &window, &Limits::default())
            .map_err(|_| CodecError::UnsupportedEvent)?;
        if !found.iter().any(|item| item.position == position) {
            return Ok(true);
        }
    }

    Ok(false)
}

pub(super) fn master_description(calendar: &IcalCst<'_>, viewer: Tz) -> Result<Option<Value>> {
    let (Some(master), _) = split(calendar)? else {
        return Ok(None);
    };
    let series = Series::of(calendar, master, viewer)?;
    let (starts_at, ends_at) = series.range(series.schedule.position())?;
    let zone = match (&series.zone, &series.tzid) {
        (Some(_), Some(tzid)) => tzid.parse::<Tz>().ok().map(|_| tzid.clone()),
        _ => Some("UTC".to_owned()),
    };
    let rule = property(master, "RRULE")?.map(IcalLine::raw_value_str);
    let extra = lines(master, "RDATE").next().is_some();
    let key = if series.zone.is_some() {
        "dateTime"
    } else {
        "date"
    };
    let mut value = json!({
        "start": { key: starts_at, "timeZone": zone },
        "end": { key: ends_at, "timeZone": zone },
    });

    if let (Some(rule), Some(_), false) = (rule, &zone, extra) {
        value["recurrence"] = json!([format!("RRULE:{rule}")]);
    }

    Ok(Some(value))
}
