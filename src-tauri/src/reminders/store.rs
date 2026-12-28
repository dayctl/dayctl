mod owners;
mod series;
pub use owners::of_series;
use owners::{Link, link, of_event, provider_series, series_owner};
pub use series::{follow_provider_split, follow_series, repeat};

use std::collections::HashMap;

use chrono::TimeDelta;
use rusqlite::{Connection, OptionalExtension, params};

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
