use super::super::model::EventInput;
use super::super::requested::Requested;
use super::super::series::{Details, Override, Series, SeriesException};
use super::Master;
use super::queued::{Queued, State, load, new_rules};
use crate::database::Result;
use crate::providers::{NewRecurrence, SeriesScope, StoredMutationV1};
use crate::recurrence::{Recurrence, RecurrenceConfig, Schedule, Zone};
use rusqlite::Connection;
use serde_json::Value;

pub fn master(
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

pub fn read_master(payload: &Value) -> Option<Master> {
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

pub fn series(connection: &Connection) -> Result<Vec<Series>> {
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

pub(super) fn exceptions(state: &State, event_id: &str, series: Schedule) -> Vec<SeriesException> {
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

pub(super) fn projected_schedule(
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
