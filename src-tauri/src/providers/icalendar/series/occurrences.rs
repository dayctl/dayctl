use super::super::recurrence::{Series, lines, split};
use super::super::writer::{finished, patch, touch, write_zoned_date};
use super::super::{CodecError, mapping::event_input, property};
use super::{DAY, RECURRING, Result, is_event, strip};
use crate::providers::mutation::EventChange;
use chrono::{DateTime, NaiveDateTime, Utc};
use chrono_tz::Tz;
use ical_wire::{
    component::vevent::VEVENT,
    tree::cst::{IcalCst, IcalItem},
};

pub(super) fn occurrence(
    series: &Series<'_, '_>,
    master: &IcalCst<'_>,
    day: &str,
) -> Result<NaiveDateTime> {
    let date = chrono::NaiveDate::parse_from_str(day, DAY).map_err(|_| CodecError::InvalidEvent)?;
    let time = series.schedule.position().time();
    let mut position = date.and_time(time);

    for line in lines(master, "RDATE") {
        for value in line.raw_value_str().split(',') {
            let extra = series.position(line, value)?;
            if extra.date() == date {
                position = extra;
            }
        }
    }

    Ok(position)
}

pub(super) fn replace_events<'a>(calendar: &mut IcalCst<'a>, events: Vec<IcalCst<'a>>) {
    let mut events = events.into_iter();
    calendar.items.retain_mut(|item| {
        if !is_event(item) {
            return true;
        }
        match events.next() {
            Some(event) => {
                *item = IcalItem::Component(Box::new(event));
                true
            }
            None => false,
        }
    });
    for event in events {
        calendar.push_component(event);
    }
}

pub(super) fn events<'a>(calendar: &IcalCst<'a>) -> Vec<IcalCst<'a>> {
    calendar.components::<VEVENT>().cloned().collect()
}

pub fn edit_occurrence<'a>(
    calendar: &IcalCst<'a>,
    day: &str,
    viewer: Tz,
    change: &EventChange,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let (Some(master), _) = split(calendar)? else {
        return Err(CodecError::UnsupportedEvent);
    };
    let series = Series::of(calendar, master, viewer)?;
    let existing = override_on(calendar, &series, day)?;
    let mut all = events(calendar);
    let index = match existing {
        Some(position) => {
            let mut found = None;
            for (index, event) in all.iter().enumerate() {
                if let Some(line) = property(event, "RECURRENCE-ID")?
                    && series.position(line, &line.raw_value_str())? == position
                {
                    found = Some(index);
                }
            }
            found.ok_or(CodecError::InvalidEvent)?
        }
        None => {
            let position = occurrence(&series, master, day)?;
            let mut event = master.clone();
            strip(&mut event, &RECURRING);
            strip(&mut event, &["DTSTART", "DTEND", "DURATION"]);
            write_position(calendar, &series, &mut event, "RECURRENCE-ID", position)?;
            write_position(calendar, &series, &mut event, "DTSTART", position)?;
            let (_, ends_at) = series.range(position)?;
            write_zoned_date(
                calendar,
                &mut event,
                "DTEND",
                &ends_at,
                series.zone.is_none(),
                series.tzid.as_deref(),
            )?;
            all.push(event);
            all.len() - 1
        }
    };
    let before = event_input(calendar, &all[index], Some(viewer))?;
    patch(calendar, &mut all[index], &before, change, stamp)?;

    let mut result = calendar.clone();
    replace_events(&mut result, all);

    finished(result)
}

pub fn remove_occurrence<'a>(
    calendar: &IcalCst<'a>,
    day: &str,
    viewer: Tz,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let (Some(master), _) = split(calendar)? else {
        return Err(CodecError::UnsupportedEvent);
    };
    let series = Series::of(calendar, master, viewer)?;
    let position = match override_on(calendar, &series, day)? {
        Some(position) => position,
        None => occurrence(&series, master, day)?,
    };
    let mut all = Vec::new();

    for mut event in events(calendar) {
        match property(&event, "RECURRENCE-ID")? {
            Some(line) if series.position(line, &line.raw_value_str())? == position => continue,
            Some(_) => (),
            None => {
                write_position(calendar, &series, &mut event, "EXDATE", position)?;
                touch(&mut event, stamp, true)?;
            }
        }
        all.push(event);
    }

    let mut result = calendar.clone();
    replace_events(&mut result, all);

    finished(result)
}

pub(super) fn override_on(
    calendar: &IcalCst<'_>,
    series: &Series<'_, '_>,
    day: &str,
) -> Result<Option<NaiveDateTime>> {
    for (_, line) in split(calendar)?.1 {
        let position = series.position(line, &line.raw_value_str())?;
        if position.format(DAY).to_string() == day {
            return Ok(Some(position));
        }
    }

    Ok(None)
}

pub(super) fn write_position(
    calendar: &IcalCst<'_>,
    series: &Series<'_, '_>,
    event: &mut IcalCst<'_>,
    name: &str,
    position: NaiveDateTime,
) -> Result<()> {
    let value = series.range(position)?.0;

    write_zoned_date(
        calendar,
        event,
        name,
        &value,
        series.zone.is_none(),
        series.tzid.as_deref(),
    )
}
