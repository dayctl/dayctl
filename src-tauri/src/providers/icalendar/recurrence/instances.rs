use super::super::{CodecError, mapping::event_input, property};
use super::expansion::Series;
use super::{DAY, Result, cancelled, lines};
use crate::events::model::EventInput;
use crate::recurrence::{self, Limits, Window};
use chrono::{DateTime, NaiveDateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use ical_wire::{
    component::vevent::VEVENT,
    tree::{cst::IcalCst, line::IcalLine},
};
use std::collections::HashSet;

pub struct Instance {
    pub position: Option<String>,
    pub original: String,
    pub input: EventInput,
}

pub type Overrides<'c, 'a> = Vec<(&'c IcalCst<'a>, &'c IcalLine<'a>)>;

pub fn split<'c, 'a>(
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

pub(super) fn original(
    input: &EventInput,
    series: Option<(&Series<'_, '_>, NaiveDateTime)>,
) -> Result<String> {
    Ok(match series {
        Some((series, position)) => series.range(position)?.0,
        None => input.starts_at.clone(),
    })
}

pub fn instances(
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

pub fn strays(calendar: &IcalCst<'_>, viewer: Tz) -> Result<bool> {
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
