use std::collections::HashMap;

use chrono::{DateTime, NaiveDate, SecondsFormat, TimeDelta};
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;

use super::model::{Event, EventInput};
use super::requested::Requested;
use super::series::{Details, Override, Series, SeriesException};
use crate::database::Result;
use crate::providers::{
    DecodedMutation, EventField, NewRecurrence, SeriesScope, StoredMutation, StoredMutationV1,
};
use crate::recurrence::{Recurrence, RecurrenceConfig, Schedule, Zone};

const DATE: &str = "%Y-%m-%d";

pub(super) struct Master {
    pub(super) schedule: Schedule,
    pub(super) time_zone: String,

    pub(super) config: Option<RecurrenceConfig>,
}

struct Instance {
    calendar_id: String,
    master_id: String,
    original: i64,
}

struct Queued {
    event_id: String,
    mutation: StoredMutationV1,
}

struct State {
    instances: HashMap<String, Instance>,
    queued: Vec<Queued>,
}

fn instant(text: &str) -> Option<i64> {
    if let Ok(date) = NaiveDate::parse_from_str(text, DATE) {
        return Some(date.and_time(Default::default()).and_utc().timestamp());
    }
    DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|value| value.timestamp())
}

fn load(connection: &Connection) -> Result<State> {
    let mut statement = connection.prepare(
        "SELECT l.event_id, l.calendar_id,
         json_extract(l.provider_payload, '$.recurringEventId'),
         COALESCE(json_extract(l.provider_payload, '$.originalStartTime.dateTime'),
           json_extract(l.provider_payload, '$.originalStartTime.date'), e.starts_at, e.start_date)
         FROM external_event_links l JOIN events e ON e.id = l.event_id
         WHERE json_extract(l.provider_payload, '$.recurringEventId') IS NOT NULL",
    )?;
    let instances = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                Instance {
                    calendar_id: row.get(1)?,
                    master_id: row.get(2)?,
                    original: instant(&row.get::<_, String>(3)?).unwrap_or_default(),
                },
            ))
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut statement = connection.prepare(
        "SELECT event_id, mutation FROM sync_outbox
         WHERE status IN ('pending', 'retry', 'processing') ORDER BY created_at, rowid",
    )?;
    let queued = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .filter_map(|row| match row {
            Ok((event_id, raw)) => match StoredMutation::decode(&raw) {
                Ok(DecodedMutation::Versioned(mutation)) => Some(Ok(Queued {
                    event_id,
                    mutation: *mutation,
                })),
                _ => None,
            },
            Err(error) => Some(Err(error)),
        })
        .collect::<rusqlite::Result<_>>()?;
    Ok(State { instances, queued })
}

fn new_rules(mutation: &StoredMutationV1) -> Option<&[String]> {
    match mutation {
        StoredMutationV1::Upsert {
            recurrence: Some(NewRecurrence { rules, .. }),
            ..
        } => Some(rules),
        _ => mutation.series()?.rules.as_deref(),
    }
}

pub(super) fn apply(connection: &Connection, events: &mut Vec<Event>, drawn: bool) -> Result<()> {
    let state = load(connection)?;
    for queued in &state.queued {
        if drawn && new_rules(&queued.mutation).is_some() {
            events.retain(|event| event.id != queued.event_id);
        }
        let (Some(series), Some(source)) = (
            queued.mutation.series(),
            state.instances.get(&queued.event_id),
        ) else {
            continue;
        };
        let affected = |id: &str| {
            state.instances.get(id).is_some_and(|instance| {
                instance.calendar_id == source.calendar_id
                    && instance.master_id == source.master_id
                    && (series.scope == SeriesScope::Series || instance.original >= source.original)
            })
        };
        match &queued.mutation {
            StoredMutationV1::Occurrence { .. } | StoredMutationV1::Move { .. } => {}
            StoredMutationV1::Delete { .. } => events.retain(|event| !affected(&event.id)),
            _ if series.rules.is_some() => events.retain(|event| !affected(&event.id)),
            StoredMutationV1::Upsert { event, changed, .. } => {
                for target in events
                    .iter_mut()
                    .filter(|target| target.id != queued.event_id && affected(&target.id))
                {
                    overlay(
                        &mut target.content,
                        event,
                        changed.as_deref(),
                        &series.previous_starts_at,
                    );
                }
            }
        }
    }
    for queued in &state.queued {
        let StoredMutationV1::Occurrence {
            original, change, ..
        } = &queued.mutation
        else {
            continue;
        };
        let Some(id) = created_occurrence(connection, &state, &queued.event_id, original)? else {
            continue;
        };
        match change {
            None => events.retain(|event| event.id != *id),
            Some(change) => {
                for event in events.iter_mut().filter(|event| event.id == *id) {
                    event.content.clone_from(change);
                }
            }
        }
    }
    let mut masters = HashMap::new();
    for event in events {
        let (Some(occurrence), Some(instance)) =
            (event.occurrence.as_mut(), state.instances.get(&event.id))
        else {
            continue;
        };
        let key = (instance.calendar_id.clone(), instance.master_id.clone());
        if !masters.contains_key(&key) {
            let found = master(connection, &key.0, &key.1)?.and_then(|master| master.config);
            masters.insert(key.clone(), found);
        }
        occurrence.recurrence = masters[&key].clone();
    }
    Ok(())
}

/// The imported occurrence of a series that was just created, if it is here.
fn created_occurrence<'a>(
    connection: &Connection,
    state: &'a State,
    series_event_id: &str,
    original: &str,
) -> Result<Option<&'a String>> {
    let master_id: Option<String> = connection
        .query_row(
            "SELECT provider_event_id FROM external_event_links WHERE event_id = ?1",
            [series_event_id],
            |row| row.get(0),
        )
        .optional()?;
    let original = instant(original);
    Ok(master_id.and_then(|master_id| {
        state
            .instances
            .iter()
            .find(|(_, instance)| {
                instance.master_id == master_id && Some(instance.original) == original
            })
            .map(|(id, _)| id)
    }))
}

fn overlay(
    target: &mut EventInput,
    edit: &EventInput,
    changed: Option<&[EventField]>,
    previous_starts_at: &str,
) {
    let includes = |field| changed.is_none_or(|changed| changed.contains(&field));
    if includes(EventField::Title) {
        target.title.clone_from(&edit.title);
    }
    if includes(EventField::Description) {
        target.description.clone_from(&edit.description);
    }
    if includes(EventField::Location) {
        target.location.clone_from(&edit.location);
    }
    if !includes(EventField::Time) || edit.all_day || target.all_day {
        return;
    }
    let parse = |text: &str| DateTime::parse_from_rfc3339(text).ok();
    let (Some(start), Some(end), Some(previous), Some(own)) = (
        parse(&edit.starts_at),
        parse(&edit.ends_at),
        parse(previous_starts_at),
        parse(&target.starts_at),
    ) else {
        return;
    };
    let moved = own + (start - previous);
    let text = |value: DateTime<chrono::FixedOffset>| {
        value.to_utc().to_rfc3339_opts(SecondsFormat::Millis, true)
    };
    target.starts_at = text(moved);
    target.ends_at = text(moved + (end - start));
}

pub(super) fn master(
    connection: &Connection,
    calendar_id: &str,
    master_id: &str,
) -> Result<Option<Master>> {
    let mut statement = connection.prepare(
        "SELECT payload FROM series_masters WHERE calendar_id = ?1 AND provider_event_id = ?2",
    )?;
    let mut rows = statement.query([calendar_id, master_id])?;
    let Some(row) = rows.next()? else {
        return Ok(None);
    };
    Ok(serde_json::from_str::<Value>(&row.get::<_, String>(0)?)
        .ok()
        .and_then(|payload| read_master(&payload)))
}

fn read_master(payload: &Value) -> Option<Master> {
    let side = |name: &str| {
        let value = &payload[name];
        value["date"].as_str().or(value["dateTime"].as_str())
    };
    let (start, end) = (side("start")?, side("end")?);
    let all_day = payload["start"]["date"].is_string();
    let time_zone = payload["start"]["timeZone"].as_str().unwrap_or("UTC");
    let schedule = Requested::parse(all_day, start, end, time_zone)
        .ok()?
        .schedule();
    let lines = payload["recurrence"].as_array()?;
    let config = match lines.as_slice() {
        [line] => line
            .as_str()?
            .strip_prefix("RRULE:")
            .and_then(|rule| RecurrenceConfig::from_provider_rule(rule, &schedule)),
        _ => None,
    };
    Some(Master {
        schedule,
        time_zone: time_zone.to_owned(),
        config,
    })
}

pub(super) fn series(connection: &Connection) -> Result<Vec<Series>> {
    let state = load(connection)?;
    let mut projected = Vec::new();
    for queued in &state.queued {
        let Some(rule) = new_rules(&queued.mutation)
            .and_then(|rules| rules.iter().find_map(|line| line.strip_prefix("RRULE:")))
        else {
            continue;
        };
        let StoredMutationV1::Upsert {
            event, recurrence, ..
        } = &queued.mutation
        else {
            continue;
        };
        let mut statement = connection
            .prepare("SELECT calendar_id FROM events WHERE id = ?1 AND deleted_at IS NULL")?;
        let mut rows = statement.query([&queued.event_id])?;
        let Some(row) = rows.next()? else {
            continue;
        };
        let calendar_id: String = row.get(0)?;
        let Some(schedule) =
            projected_schedule(connection, &state, queued, event, recurrence.as_ref())?
        else {
            continue;
        };
        projected.push(Series {
            id: queued.event_id.clone(),
            revision: 0,
            calendar_id,
            details: Details {
                title: event.title.clone(),
                location: event.location.clone(),
                description: event.description.clone(),
            },
            schedule,
            recurrence: Recurrence {
                rule: Some(rule.to_owned()),
                ..Recurrence::default()
            },
            exceptions: exceptions(&state, &queued.event_id, schedule),
        });
    }
    Ok(projected)
}

fn exceptions(state: &State, event_id: &str, series: Schedule) -> Vec<SeriesException> {
    let time_zone = match series {
        Schedule::Timed {
            zone: Zone::Named(zone),
            ..
        } => zone.name(),
        _ => "UTC",
    };
    state
        .queued
        .iter()
        .filter(|queued| queued.event_id == event_id)
        .filter_map(|queued| {
            let StoredMutationV1::Occurrence {
                original_start,
                change,
                ..
            } = &queued.mutation
            else {
                return None;
            };
            let replacement = match change {
                None => None,
                Some(change) => Some(Override {
                    details: Details {
                        title: change.title.clone(),
                        location: change.location.clone(),
                        description: change.description.clone(),
                    },
                    schedule: Requested::parse(
                        change.all_day,
                        &change.starts_at,
                        &change.ends_at,
                        time_zone,
                    )
                    .ok()?
                    .schedule(),
                }),
            };
            Some(SeriesException {
                position: series.parse_position(original_start).ok()?,
                replacement,
            })
        })
        .collect()
}

fn projected_schedule(
    connection: &Connection,
    state: &State,
    queued: &Queued,
    event: &EventInput,
    recurrence: Option<&NewRecurrence>,
) -> Result<Option<Schedule>> {
    let parse = |time_zone: &str, starts_at: &str, ends_at: &str| {
        Requested::parse(event.all_day, starts_at, ends_at, time_zone)
            .ok()
            .map(Requested::schedule)
    };
    if let Some(recurrence) = recurrence {
        return Ok(parse(
            &recurrence.time_zone,
            &event.starts_at,
            &event.ends_at,
        ));
    }
    let Some(source) = state.instances.get(&queued.event_id) else {
        return Ok(None);
    };
    let Some(master) = master(connection, &source.calendar_id, &source.master_id)? else {
        return Ok(None);
    };
    let edited = parse(&master.time_zone, &event.starts_at, &event.ends_at);
    let whole = queued
        .mutation
        .series()
        .is_some_and(|series| series.scope == SeriesScope::Series);

    Ok(edited.map(|edited| match (whole, edited, master.schedule) {
        (
            true,
            Schedule::Timed {
                start,
                zone,
                seconds,
            },
            Schedule::Timed { start: first, .. },
        ) => Schedule::Timed {
            start: first.date().and_time(start.time()),
            zone,
            seconds,
        },
        (true, Schedule::AllDay { days, .. }, Schedule::AllDay { start, .. }) => {
            Schedule::AllDay { start, days }
        }
        (_, edited, _) => edited,
    }))
}

pub(super) fn is_projected(connection: &Connection, event_id: &str) -> Result<bool> {
    Ok(load(connection)?
        .queued
        .iter()
        .any(|queued| queued.event_id == event_id && new_rules(&queued.mutation).is_some()))
}

pub(super) fn shifted(
    first: &str,
    occurrence: &str,
    edited: (&str, &str),
) -> Option<(String, String)> {
    let parse = |text: &str| DateTime::parse_from_rfc3339(text).ok();
    let (first, occurrence, start, end) = (
        parse(first)?,
        parse(occurrence)?,
        parse(edited.0)?,
        parse(edited.1)?,
    );
    let moved = first + (start - occurrence);
    let text = |value: DateTime<chrono::FixedOffset>| {
        value.to_utc().to_rfc3339_opts(SecondsFormat::Millis, true)
    };
    let length: TimeDelta = end - start;
    Some((text(moved), text(moved + length)))
}
