mod occurrences;
pub(super) use occurrences::{edit_occurrence, remove_occurrence};
use occurrences::{events, replace_events};

use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use ical_wire::tree::cst::{IcalCst, IcalItem};

use super::recurrence::{Series, instant, lines, split, strays};
use super::writer::{finished, patch, touch, validated, write_zoned_date};
use super::{CodecError, mapping::event_input, property};
use crate::events::model::EventInput;
use crate::providers::mutation::{EventChange, EventField};

type Result<T> = std::result::Result<T, CodecError>;

const DAY: &str = "%Y%m%d";
const RECURRING: [&str; 3] = ["RRULE", "RDATE", "EXDATE"];

fn strip(event: &mut IcalCst<'_>, names: &[&str]) {
    event.items.retain(|item| {
        !matches!(item, IcalItem::Prop(line)
            if names.iter().any(|name| line.name.get().eq_ignore_ascii_case(name)))
    });
}

fn is_event(item: &IcalItem<'_>) -> bool {
    matches!(item, IcalItem::Component(child)
        if child.begin.as_ref().is_some_and(|line| line.raw_value_str().eq_ignore_ascii_case("VEVENT")))
}

fn shifted(value: &str, shift: TimeDelta, series: &Series<'_, '_>) -> Result<String> {
    let Some(zone) = &series.zone else {
        return Ok(value.to_owned());
    };
    let local = zone.local(instant(value)?)? + shift;

    Ok(zone
        .instant(local)?
        .format(super::recurrence::INSTANT)
        .to_string())
}

fn shift_positions(
    calendar: &IcalCst<'_>,
    series: &Series<'_, '_>,
    event: &mut IcalCst<'_>,
    name: &'static str,
    shift: TimeDelta,
) -> Result<()> {
    let mut positions = Vec::new();
    for line in lines(event, name) {
        for value in line.raw_value_str().split(',') {
            positions.push(series.position(line, value)?);
        }
    }
    strip(event, &[name]);
    for position in positions {
        let value = shifted(&series.range(position)?.0, shift, series)?;
        write_zoned_date(
            calendar,
            event,
            name,
            &value,
            series.zone.is_none(),
            series.tzid.as_deref(),
        )?;
    }

    Ok(())
}

fn follow(before: &EventInput, own: &EventInput, new: &EventInput) -> EventInput {
    let mut result = own.clone();
    if own.title == before.title {
        result.title.clone_from(&new.title);
    }
    if own.description == before.description {
        result.description.clone_from(&new.description);
    }
    if own.location == before.location {
        result.location.clone_from(&new.location);
    }

    result
}

pub(super) fn edit_series<'a>(
    calendar: &IcalCst<'a>,
    viewer: Tz,
    change: &EventChange,
    previous_starts_at: &str,
    rules: Option<&[String]>,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let (Some(master), _) = split(calendar)? else {
        return Err(CodecError::UnsupportedEvent);
    };
    let series = Series::of(calendar, master, viewer)?;
    let edit = validated(change)?;
    let before = event_input(calendar, master, Some(viewer))?;
    if before.all_day != edit.all_day {
        return Err(CodecError::UnsupportedEvent);
    }

    let mut new = before.clone();
    let mut shift = TimeDelta::zero();
    if change.includes(EventField::Title) {
        new.title.clone_from(&edit.title);
    }
    if change.includes(EventField::Description) {
        new.description.clone_from(&edit.description);
    }
    if change.includes(EventField::Location) {
        new.location.clone_from(&edit.location);
    }
    if let Some(zone) = &series.zone
        && change.includes(EventField::Time)
    {
        shift = zone.local(instant(&edit.starts_at)?)?.time()
            - zone.local(instant(previous_starts_at)?)?.time();
        new.starts_at = shifted(&before.starts_at, shift, &series)?;
        let length = instant(&edit.ends_at)? - instant(&edit.starts_at)?;
        new.ends_at = (instant(&new.starts_at)? + length)
            .format(super::recurrence::INSTANT)
            .to_string();
    }

    let moved = new.starts_at != before.starts_at || new.ends_at != before.ends_at;
    let mut all = events(calendar);

    for event in &mut all {
        if property(event, "RECURRENCE-ID")?.is_none() {
            let own = EventChange {
                event: new.clone(),
                changed: None,
                recurrence: None,
            };
            patch(calendar, event, &before, &own, stamp)?;
            if !shift.is_zero() {
                shift_positions(calendar, &series, event, "EXDATE", shift)?;
                shift_positions(calendar, &series, event, "RDATE", shift)?;
            }
            if let Some(rules) = rules {
                strip(event, &["RRULE"]);
                for rule in rules {
                    event.push_raw(rule).map_err(|_| CodecError::InvalidEvent)?;
                }
                touch(event, stamp, !moved)?;
            }
            continue;
        }

        let current = event_input(calendar, event, Some(viewer))?;
        let mut updated = follow(&before, &current, &new);
        let line = property(event, "RECURRENCE-ID")?.ok_or(CodecError::InvalidEvent)?;
        let position = series.position(line, &line.raw_value_str())?;
        if !shift.is_zero() {
            let (starts_at, ends_at) = series.range(position)?;
            if current.starts_at == starts_at && current.ends_at == ends_at {
                updated.starts_at = shifted(&starts_at, shift, &series)?;
                updated.ends_at = (instant(&updated.starts_at)?
                    + (instant(&new.ends_at)? - instant(&new.starts_at)?))
                .format(super::recurrence::INSTANT)
                .to_string();
            }
        }
        let own = EventChange {
            event: updated,
            changed: None,
            recurrence: None,
        };
        patch(calendar, event, &current, &own, stamp)?;
        if !shift.is_zero() {
            shift_positions(calendar, &series, event, "RECURRENCE-ID", shift)?;
        }
    }

    let mut result = calendar.clone();
    replace_events(&mut result, all);
    if rules.is_some() && strays(&result, viewer)? {
        return Err(CodecError::UnsupportedEvent);
    }

    finished(result)
}
