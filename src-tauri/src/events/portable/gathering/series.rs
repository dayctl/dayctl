mod positions;
use positions::{most_common_details, positions};

use super::super::super::model::{Event, EventInput};
use super::super::super::projection;
use super::super::super::series::{Details, Override, SeriesException, SeriesInput};
use super::super::{Portable, PortableContent, PortableItem};
use super::OWN_UID;
use super::{EXPORT_WINDOW, Source};
use crate::database::Result;
use crate::recurrence::{self, Limits, Recurrence, Schedule, Window, Zone};
use chrono::{DateTime, NaiveDate, TimeDelta, Utc};
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;
use std::collections::BTreeSet;

pub fn provider_series(
    connection: &Connection,
    calendar_id: &str,
    series_id: &str,
    instances: Vec<Source>,
) -> Result<Vec<PortableItem>> {
    let uid = instances
        .iter()
        .find_map(|instance| instance.payload["iCalUID"].as_str())
        .map_or_else(|| format!("{series_id}{OWN_UID}"), str::to_owned);
    if let Some(series) = rebuilt(connection, calendar_id, series_id, &instances)? {
        return Ok(vec![PortableItem::Event(Portable {
            uid,
            content: series,
            guests: false,
        })]);
    }
    Ok(instances
        .into_iter()
        .map(|instance| {
            PortableItem::Event(Portable {
                uid: format!("{uid}#{}", instance.event.id),
                content: PortableContent::Event(instance.event.content),
                guests: false,
            })
        })
        .collect())
}

pub fn local_schedule(input: &EventInput, zone: Zone) -> Option<Schedule> {
    if input.all_day {
        let start: NaiveDate = input.starts_at.parse().ok()?;
        let end: NaiveDate = input.ends_at.parse().ok()?;
        return Some(Schedule::AllDay {
            start,
            days: u32::try_from((end - start).num_days()).ok()?,
        });
    }
    let start: DateTime<Utc> = input.starts_at.parse().ok()?;
    let end: DateTime<Utc> = input.ends_at.parse().ok()?;
    Some(Schedule::Timed {
        start: zone.local(start, chrono_tz::UTC),
        zone,
        seconds: u32::try_from((end - start).num_seconds().max(1)).ok()?,
    })
}

pub fn rebuilt(
    connection: &Connection,
    calendar_id: &str,
    series_id: &str,
    instances: &[Source],
) -> Result<Option<PortableContent>> {
    let payload: Option<String> = connection
        .query_row(
            "SELECT payload FROM series_masters WHERE calendar_id = ?1 AND provider_event_id = ?2",
            [calendar_id, series_id],
            |row| row.get(0),
        )
        .optional()?;
    let Some(payload) = payload.and_then(|raw| serde_json::from_str::<Value>(&raw).ok()) else {
        return Ok(None);
    };
    let rules: Vec<&str> = payload["recurrence"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let rule = rules.iter().find_map(|line| line.strip_prefix("RRULE:"));
    let (Some(master), Some(rule)) = (projection::read_master(&payload), rule) else {
        return Ok(None);
    };
    if rules
        .iter()
        .any(|line| line.starts_with("RDATE") || line.starts_with("EXRULE"))
    {
        return Ok(None);
    }
    let schedule = master.schedule;
    let zone = match schedule {
        Schedule::Timed { zone, .. } => zone,
        Schedule::AllDay { .. } => Zone::Utc,
    };
    let mut recurrence = Recurrence {
        rule: Some(rule.to_owned()),
        ..Recurrence::default()
    };
    if recurrence::validate(&schedule, &recurrence).is_err() {
        return Ok(None);
    }

    let Some(positions) = positions(instances, zone) else {
        return Ok(None);
    };
    let Some(common) = most_common_details(positions.values().copied()) else {
        return Ok(None);
    };

    let (Some(first), Some(last)) = (
        positions.keys().next().copied(),
        positions.keys().next_back().copied(),
    ) else {
        return Ok(None);
    };
    let mut generated = BTreeSet::new();
    let mut from = first;
    while from <= last {
        let window = Window {
            start: from.and_utc() - TimeDelta::days(1),
            end: (from + EXPORT_WINDOW)
                .min(last + TimeDelta::days(2))
                .and_utc(),
            viewer: chrono_tz::UTC,
        };
        let Ok(found) =
            recurrence::expand(&schedule, &recurrence, &[], &window, &Limits::default())
        else {
            return Ok(None);
        };
        generated.extend(found.into_iter().map(|item| item.position));
        from += EXPORT_WINDOW;
    }
    recurrence.exdates = generated
        .iter()
        .copied()
        .filter(|position| (first..=last).contains(position) && !positions.contains_key(position))
        .collect();
    recurrence.rdates = positions
        .keys()
        .copied()
        .filter(|position| !generated.contains(position))
        .collect();
    let mut exceptions = Vec::new();
    for (position, event) in positions {
        let Some(actual) = local_schedule(&event.content, zone) else {
            return Ok(None);
        };
        let details = details(event);
        if actual != schedule.at(position) || details != common {
            exceptions.push(SeriesException {
                position,
                replacement: Some(Override {
                    details,
                    schedule: actual,
                }),
            });
        }
    }
    let limit = Limits::default().max_dates;
    if recurrence.exdates.len() > limit || recurrence.rdates.len() > limit {
        return Ok(None);
    }
    Ok(Some(PortableContent::Series(
        Box::new(SeriesInput {
            details: common,
            schedule,
            recurrence,
        }),
        exceptions,
    )))
}

pub fn details(event: &Event) -> Details {
    Details {
        title: event.content.title.clone(),
        location: event.content.location.clone(),
        description: event.content.description.clone(),
    }
}
