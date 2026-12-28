use super::super::model::Event;
use super::instant;
use super::occurrences::{Instance, created_occurrence, overlay};
use super::series::master;
use crate::database::Result;
use crate::providers::{
    DecodedMutation, NewRecurrence, SeriesScope, StoredMutation, StoredMutationV1,
};
use rusqlite::Connection;
use std::collections::HashMap;

pub(super) struct Queued {
    pub(super) event_id: String,
    pub(super) mutation: StoredMutationV1,
}

pub(super) struct State {
    pub(super) instances: HashMap<String, Instance>,
    pub(super) queued: Vec<Queued>,
}

pub(super) fn load(connection: &Connection) -> Result<State> {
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

pub(super) fn new_rules(mutation: &StoredMutationV1) -> Option<&[String]> {
    match mutation {
        StoredMutationV1::Upsert {
            recurrence: Some(NewRecurrence { rules, .. }),
            ..
        } => Some(rules),
        _ => mutation.series()?.rules.as_deref(),
    }
}

pub fn apply(connection: &Connection, events: &mut Vec<Event>, drawn: bool) -> Result<()> {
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
