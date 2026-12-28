use super::owners::{Link, link, provider_series, series_owner};
use super::{read, set_series, write};
use crate::database::Result;
use chrono::{NaiveDate, NaiveDateTime};
use rusqlite::Connection;
use std::collections::HashMap;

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

pub(super) const TIMED: &str = "%Y%m%dT%H%M%S";

pub(super) fn position(text: &str) -> Option<NaiveDateTime> {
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

pub(super) fn occurrences(
    connection: &Connection,
    series: &str,
) -> Result<HashMap<String, Vec<i32>>> {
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

pub fn repeat(connection: &Connection, event_id: &str) -> Result<()> {
    match read(connection, event_id)? {
        Some(minutes) => set_series(connection, event_id, &minutes),
        None => Ok(()),
    }
}
