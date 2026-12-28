mod properties;
pub use properties::write_zoned_date;
pub(super) use properties::{patch_text, patch_time, set_line};

use super::super::recurrence::lines;
use super::super::{CodecError, mapping};
use super::creation::{add_timezone, recurrence_zone, write_rules, write_times};
use super::{Result, finished, touch, validated};
use crate::events::model::EventInput;
use crate::providers::mutation::{EventChange, EventField};
use chrono::{DateTime, Utc};
use ical_wire::{
    component::vevent::VEVENT,
    tree::cst::{IcalCst, IcalItem},
};

pub fn edit_event<'a>(
    calendar: &IcalCst<'a>,
    change: &EventChange,
    stamp: DateTime<Utc>,
) -> Result<IcalCst<'a>> {
    let before = mapping::single_event(calendar, None)?;
    let mut result = calendar.clone();
    let mut event = result
        .component::<VEVENT>()
        .ok_or(CodecError::InvalidEvent)?
        .clone();

    let series = ["RRULE", "RDATE", "EXDATE", "EXRULE"]
        .iter()
        .any(|name| lines(&event, name).next().is_some());
    let input = validated(change)?;
    let retimed = change.includes(EventField::Time)
        && (before.all_day, &before.starts_at, &before.ends_at)
            != (input.all_day, &input.starts_at, &input.ends_at);
    if series && (retimed || change.recurrence.is_some()) {
        return Err(CodecError::UnsupportedEvent);
    }

    patch(calendar, &mut event, &before, change, stamp)?;

    if let Some(recurrence) = &change.recurrence {
        let zone = recurrence_zone(&recurrence.time_zone, input.all_day)?;
        if let Some(zone) = zone {
            add_timezone(&mut result, zone, &input.starts_at)?;
        }
        event.items.retain(|item| {
            !matches!(item, IcalItem::Prop(line)
                if ["DTSTART", "DTEND", "DURATION"]
                    .iter()
                    .any(|name| line.name.get().eq_ignore_ascii_case(name)))
        });
        write_times(&result, &mut event, &input, zone.map(|zone| zone.name()))?;
        write_rules(&mut event, &recurrence.rules)?;
    }

    *result
        .component_mut::<VEVENT>()
        .ok_or(CodecError::InvalidEvent)? = event;

    finished(result)
}

pub fn patch(
    calendar: &IcalCst<'_>,
    event: &mut IcalCst<'_>,
    before: &EventInput,
    change: &EventChange,
    stamp: DateTime<Utc>,
) -> Result<()> {
    let input = validated(change)?;
    let time_changed = change.includes(EventField::Time)
        && (before.all_day != input.all_day
            || before.starts_at != input.starts_at
            || before.ends_at != input.ends_at);

    let fields = [
        (
            EventField::Title,
            "SUMMARY",
            Some(before.title.as_str()),
            Some(input.title.as_str()),
        ),
        (
            EventField::Description,
            "DESCRIPTION",
            before.description.as_deref(),
            input.description.as_deref(),
        ),
        (
            EventField::Location,
            "LOCATION",
            before.location.as_deref(),
            input.location.as_deref(),
        ),
    ];

    let mut modified = time_changed || change.recurrence.is_some();

    if time_changed {
        patch_time(calendar, event, before, &input)?;
    }

    for (field, name, old, new) in fields {
        if change.includes(field) && old != new {
            patch_text(event, name, new)?;
            modified = true;
        }
    }

    if modified {
        touch(event, stamp, time_changed || change.recurrence.is_some())?;
    }

    Ok(())
}
