use std::collections::HashMap;

use chrono::{NaiveDate, NaiveDateTime, TimeDelta};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;

use super::alarms;
use crate::database::{Error, Result};
use crate::events::model::Event;

const LONGEST: i32 = 28 * 24 * 60;
const LATEST: i32 = -24 * 60;
const MOST: usize = 8;
const CREATED_RESOURCE: &str = "_dayctl.ics";

pub const LONGEST_LEAD: TimeDelta = TimeDelta::minutes(LONGEST as i64);

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reminders {
    pub minutes: Option<Vec<i32>>,
    pub synced: bool,
}

pub struct SeriesReminders {
    whole: Reminders,
    occurrences: HashMap<String, Vec<i32>>,
}

impl SeriesReminders {
    pub fn at(&self, position: &str) -> Reminders {
        match self.occurrences.get(position) {
            Some(minutes) => local(minutes.clone()),
            None => self.whole.clone(),
        }
    }
}

fn local(minutes: Vec<i32>) -> Reminders {
    Reminders {
        minutes: Some(minutes),
        synced: false,
    }
}

pub fn accepted(minutes: i32) -> bool {
    (LATEST..=LONGEST).contains(&minutes)
}

pub fn checked(mut minutes: Vec<i32>) -> Result<Vec<i32>> {
    minutes.sort_unstable();
    minutes.dedup();

    if minutes.len() > MOST {
        return Err(Error::Invalid("An event can have up to 8 reminders."));
    }
    if !minutes.iter().all(|value| accepted(*value)) {
        return Err(Error::Invalid(
            "Choose a reminder up to 4 weeks before the event.",
        ));
    }
    Ok(minutes)
}

fn read(connection: &Connection, owner: &str) -> Result<Option<Vec<i32>>> {
    let stored: Option<String> = connection
        .prepare("SELECT minutes FROM event_reminders WHERE owner = ?1")?
        .query_row([owner], |row| row.get(0))
        .optional()?;

    Ok(stored.and_then(|text| serde_json::from_str(&text).ok()))
}

fn write(connection: &Connection, owner: &str, minutes: &[i32]) -> Result<()> {
    let text = serde_json::to_string(minutes).map_err(|_| Error::Storage)?;

    connection.execute(
        "INSERT INTO event_reminders (owner, minutes) VALUES (?1, ?2)
         ON CONFLICT(owner) DO UPDATE SET minutes = excluded.minutes",
        params![owner, text],
    )?;
    Ok(())
}

pub fn set_calendar_defaults(
    connection: &Connection,
    calendar_id: &str,
    reminders: &str,
) -> Result<usize> {
    connection
        .execute(
            "INSERT INTO calendar_default_reminders (calendar_id, reminders) VALUES (?1, ?2)
             ON CONFLICT(calendar_id) DO UPDATE SET reminders = excluded.reminders
             WHERE reminders != excluded.reminders",
            [calendar_id, reminders],
        )
        .map_err(Into::into)
}

fn occurrences(connection: &Connection, series: &str) -> Result<HashMap<String, Vec<i32>>> {
    let mut statement = connection.prepare(
        "SELECT substr(owner, length(?1) + 2), minutes FROM event_reminders
         WHERE owner > ?1 || '/' AND owner < ?1 || '0'",
    )?;
    let rows = statement
        .query_map([series], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(rows
        .into_iter()
        .filter_map(|(position, text)| Some((position, serde_json::from_str(&text).ok()?)))
        .collect())
}

struct Link {
    calendar_id: String,
    provider_id: String,
    master_id: Option<String>,
    reminders: Option<String>,
    defaults: Option<String>,
    resource: Option<String>,
}

fn link(connection: &Connection, event_id: &str) -> Result<Option<Link>> {
    connection
        .prepare(
            "SELECT l.calendar_id, l.provider_event_id,
             json_extract(l.provider_payload, '$.recurringEventId'),
             json_extract(l.provider_payload, '$.reminders'),
             d.reminders,
             IIF(instr(l.provider_payload, 'VALARM') > 0,
                 json_extract(l.provider_payload, '$.ical'), NULL)
             FROM external_event_links l 
             LEFT JOIN calendar_default_reminders d ON d.calendar_id = l.calendar_id
             WHERE l.event_id = ?1",
        )?
        .query_row([event_id], |row| {
            Ok(Link {
                calendar_id: row.get(0)?,
                provider_id: row.get(1)?,
                master_id: row.get(2)?,
                reminders: row.get(3)?,
                defaults: row.get(4)?,
                resource: row.get(5)?,
            })
        })
        .optional()
        .map_err(Into::into)
}

fn sibling_resource(
    connection: &Connection,
    calendar_id: &str,
    master_id: &str,
) -> Result<Option<String>> {
    connection
        .prepare(
            "SELECT json_extract(provider_payload, '$.ical') FROM external_event_links
             WHERE calendar_id = ?1 AND provider_event_id > ?2 || '#'
             AND provider_event_id < ?2 || '$'
             AND instr(provider_payload, 'VALARM') > 0
             AND json_extract(provider_payload, '$.ical') IS NOT NULL LIMIT 1",
        )?
        .query_row(params![calendar_id, master_id], |row| row.get(0))
        .optional()
        .map_err(Into::into)
}

fn provider(connection: &Connection, link: &Link) -> Result<Reminders> {
    let json = |text: &Option<String>| {
        text.as_deref()
            .and_then(|text| serde_json::from_str::<Value>(text).ok())
    };
    let minutes = match (json(&link.reminders), &link.resource, &link.master_id) {
        (Some(reminders), ..) => alarms::google(&reminders, json(&link.defaults).as_ref()),
        (None, Some(resource), _) => alarms::icalendar(resource),
        (None, None, Some(master)) => sibling_resource(connection, &link.calendar_id, master)?
            .as_deref()
            .and_then(alarms::icalendar),
        _ => None,
    };

    Ok(Reminders {
        synced: minutes.is_some(),
        minutes,
    })
}

fn provider_series(calendar_id: &str, master_id: &str) -> String {
    let master_id = master_id
        .strip_suffix(CREATED_RESOURCE)
        .unwrap_or(master_id);

    format!("{calendar_id}/{master_id}")
}

fn simple(id: &str) -> String {
    id.replace('-', "")
}

fn series_owner(connection: &Connection, event_id: &str) -> Result<String> {
    let calendar_id: Option<String> = connection
        .query_row(
            "SELECT calendar_id FROM events WHERE id = ?1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?;
    let Some(calendar_id) = calendar_id else {
        return Ok(event_id.to_owned());
    };
    let split: Option<String> = connection
        .query_row(
            "SELECT id FROM sync_outbox WHERE event_id = ?1
             AND json_extract(mutation, '$.mutation.series.scope') = 'following'
             ORDER BY created_at DESC, rowid DESC LIMIT 1",
            [event_id],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(split) = split {
        return Ok(provider_series(&calendar_id, &simple(&split)));
    }
    Ok(match link(connection, event_id)? {
        Some(link) => provider_series(
            &link.calendar_id,
            link.master_id.as_deref().unwrap_or(&link.provider_id),
        ),
        None => provider_series(&calendar_id, &simple(event_id)),
    })
}

pub fn of_series(connection: &Connection, series_id: &str) -> Result<SeriesReminders> {
    let owner = series_owner(connection, series_id)?;
    let whole = match read(connection, &owner)? {
        Some(minutes) => local(minutes),
        None => match link(connection, series_id)? {
            Some(link) => provider(connection, &link)?,
            None => Reminders::default(),
        },
    };

    Ok(SeriesReminders {
        whole,
        occurrences: occurrences(connection, &owner)?,
    })
}

fn of_event(connection: &Connection, event: &Event) -> Result<Reminders> {
    let link = link(connection, &event.id)?;

    if let (Some(occurrence), Some(link)) = (&event.occurrence, &link)
        && let Some(master) = &link.master_id
    {
        let series = provider_series(&link.calendar_id, master);
        let own = read(
            connection,
            &format!("{series}/{}", occurrence.original_start),
        )?;

        if let Some(minutes) = own.map_or_else(|| read(connection, &series), |own| Ok(Some(own)))? {
            return Ok(local(minutes));
        }
    } else if let Some(minutes) = read(connection, &event.id)? {
        return Ok(local(minutes));
    }

    link.map_or(Ok(Reminders::default()), |link| provider(connection, &link))
}

pub fn attach(connection: &Connection, event: &mut Event) -> Result<()> {
    let Reminders { minutes, synced } = of_event(connection, event)?;

    event.reminders = minutes;
    event.reminders_synced = synced;
    Ok(())
}

pub fn set_event(connection: &Connection, event_id: &str, minutes: &[i32]) -> Result<()> {
    write(connection, event_id, minutes)
}

pub fn set_series(connection: &Connection, series_id: &str, minutes: &[i32]) -> Result<()> {
    let owner = series_owner(connection, series_id)?;

    connection.execute(
        "DELETE FROM event_reminders WHERE owner > ?1 || '/' AND owner < ?1 || '0'",
        [&owner],
    )?;
    write(connection, &owner, minutes)
}

pub fn set_occurrence(
    connection: &Connection,
    series_id: &str,
    position: &str,
    minutes: &[i32],
) -> Result<()> {
    let owner = match link(connection, series_id)? {
        Some(Link {
            calendar_id,
            master_id: Some(master),
            ..
        }) => provider_series(&calendar_id, &master),
        _ => series_owner(connection, series_id)?,
    };

    write(connection, &format!("{owner}/{position}"), minutes)
}

pub fn repeat(connection: &Connection, event_id: &str) -> Result<()> {
    match read(connection, event_id)? {
        Some(minutes) => set_series(connection, event_id, &minutes),
        None => Ok(()),
    }
}

pub fn follow_series(
    connection: &Connection,
    source: &str,
    target: &str,
    from: &str,
    to: &str,
) -> Result<()> {
    let split = source != target;

    if split && let Some(minutes) = read(connection, source)? {
        write(connection, target, &minutes)?;
    }
    let (Some(old), Some(new)) = (position(from), position(to)) else {
        return Ok(());
    };
    let delta = new - old;

    if !split && delta.is_zero() {
        return Ok(());
    }
    let moved: Vec<_> = occurrences(connection, source)?
        .into_iter()
        .filter(|(at, _)| !split || at.as_str() >= from)
        .collect();

    for (at, _) in &moved {
        connection.execute(
            "DELETE FROM event_reminders WHERE owner = ?1 || '/' || ?2",
            [source, at],
        )?;
    }
    for (at, minutes) in &moved {
        if let Some(shifted) = position(at) {
            let format = if at.len() == 8 { "%Y%m%d" } else { TIMED };
            let at = (shifted + delta).format(format);

            write(connection, &format!("{target}/{at}"), minutes)?;
        }
    }
    Ok(())
}

const TIMED: &str = "%Y%m%dT%H%M%S";

fn position(text: &str) -> Option<NaiveDateTime> {
    NaiveDateTime::parse_from_str(text, TIMED)
        .or_else(|_| {
            NaiveDate::parse_from_str(text, "%Y%m%d").map(|date| date.and_time(Default::default()))
        })
        .ok()
}

pub fn follow_provider_split(connection: &Connection, event_id: &str) -> Result<()> {
    let Some(Link {
        calendar_id,
        master_id: Some(master),
        ..
    }) = link(connection, event_id)?
    else {
        return Ok(());
    };

    match read(connection, &provider_series(&calendar_id, &master))? {
        Some(minutes) => write(connection, &series_owner(connection, event_id)?, &minutes),
        None => Ok(()),
    }
}
