mod series;
pub(super) use series::provider_series;

use super::super::model::Event;
use super::super::repository;
use super::super::series::SeriesInput;
use super::super::series_rows::load;
use super::insertion::series_ids;
use super::{Portable, PortableContent, PortableItem};
use crate::database::Result;
use chrono::TimeDelta;
use rusqlite::Connection;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};

pub(super) struct Source {
    event: Event,
    payload: Value,
}

pub fn gather(connection: &Connection, calendar_id: &str) -> Result<Vec<PortableItem>> {
    let mut uids: HashMap<String, String> = connection
        .prepare("SELECT event_id, uid FROM imported_events WHERE calendar_id = ?1")?
        .query_map([calendar_id], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let mut payloads: HashMap<String, Value> = connection
        .prepare(
            "SELECT event_id, provider_payload FROM external_event_links WHERE calendar_id = ?1",
        )?
        .query_map([calendar_id], |row| {
            Ok((row.get(0)?, row.get::<_, String>(1)?))
        })?
        .map(|row| {
            row.map(|(id, payload)| (id, serde_json::from_str(&payload).unwrap_or(Value::Null)))
        })
        .collect::<rusqlite::Result<_>>()?;
    let mut items = Vec::new();
    let mut grouped: BTreeMap<String, Vec<Source>> = BTreeMap::new();
    let mut resources = HashSet::new();

    for event in repository::of_calendar(connection, calendar_id)? {
        let payload = payloads.remove(&event.id).unwrap_or(Value::Null);
        let series = payload["recurringEventId"].as_str().map(str::to_owned);
        if let Some(ical) = payload["ical"].as_str() {
            resources.extend(series.clone());
            items.push(PortableItem::Resource(ical.to_owned()));
        } else if let Some(series) = series {
            grouped
                .entry(series)
                .or_default()
                .push(Source { event, payload });
        } else {
            let uid = payload["iCalUID"]
                .as_str()
                .map(str::to_owned)
                .or_else(|| uids.remove(&event.id))
                .unwrap_or_else(|| format!("{}{OWN_UID}", event.id));
            items.push(PortableItem::Event(Portable {
                uid,
                content: PortableContent::Event(event.content),
                guests: false,
            }));
        }
    }
    grouped.retain(|series, _| !resources.contains(series));
    for (series, instances) in grouped {
        items.extend(provider_series(
            connection,
            calendar_id,
            &series,
            instances,
        )?);
    }
    for id in series_ids(connection, calendar_id)? {
        let stored = load(connection, &id)?;
        items.push(PortableItem::Event(Portable {
            uid: uids.remove(&id).unwrap_or_else(|| format!("{id}{OWN_UID}")),
            content: PortableContent::Series(
                Box::new(SeriesInput {
                    details: stored.details,
                    schedule: stored.schedule,
                    recurrence: stored.recurrence,
                }),
                stored.exceptions,
            ),
            guests: false,
        }));
    }
    Ok(items)
}

pub(super) const EXPORT_WINDOW: TimeDelta = TimeDelta::days(700);

pub(super) const OWN_UID: &str = "@dayctl";
