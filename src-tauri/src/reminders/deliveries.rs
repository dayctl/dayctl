use chrono::{DateTime, TimeDelta, Utc};
use rusqlite::{Connection, Row, params};
use serde::{Deserialize, Serialize};

use super::engine::TEST;
use crate::database::{Error, Result};

const LISTED: usize = 200;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Delivery {
    pub id: String,
    pub event_id: String,
    pub title: String,
    pub all_day: bool,
    pub starts_at: String,
    pub ends_at: String,
    pub remind_at: String,
    pub missed: bool,
    pub unread: bool,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deliveries {
    pub active: Vec<Delivery>,
    pub history: Vec<Delivery>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub event_id: String,
    pub starts_at: String,
    pub all_day: bool,
}

impl Target {
    pub fn of(id: &str) -> Option<Self> {
        let (event_id, rest) = id.split_once('@')?;
        let (starts_at, _) = rest.split_once('#')?;

        Some(Self {
            event_id: event_id.to_owned(),
            starts_at: starts_at.to_owned(),
            all_day: !starts_at.contains('T'),
        })
    }
}

fn read(row: &Row) -> rusqlite::Result<Delivery> {
    let state: String = row.get(7)?;

    Ok(Delivery {
        id: row.get(0)?,
        event_id: row.get(1)?,
        title: row.get(2)?,
        all_day: row.get(3)?,
        starts_at: row.get(4)?,
        ends_at: row.get(5)?,
        remind_at: DateTime::from_timestamp(row.get(6)?, 0)
            .unwrap_or_default()
            .format("%Y-%m-%dT%H:%M:%SZ")
            .to_string(),
        missed: state == "missed",
        unread: row.get(8)?,
    })
}

fn select(connection: &Connection, filter: &str, value: &str) -> Result<Vec<Delivery>> {
    let mut statement = connection.prepare(&format!(
        "SELECT id, event_id, title, all_day, starts_at, ends_at, remind_at, state, unread
         FROM reminder_deliveries WHERE {filter} ORDER BY remind_at DESC, id LIMIT {LISTED}"
    ))?;
    let rows = statement
        .query_map([value], read)?
        .collect::<rusqlite::Result<_>>()?;

    Ok(rows)
}

pub fn list(
    connection: &Connection,
    now: DateTime<Utc>,
    today: &str,
    history_days: i64,
) -> Result<Deliveries> {
    let mut active = select(
        connection,
        "state = 'delivered' AND in_app = 1 AND (all_day = 1 OR ends_at > ?1)",
        &now.format("%Y-%m-%dT%H:%M:%S").to_string(),
    )?;
    active.retain(|delivery| !delivery.all_day || delivery.ends_at.as_str() > today);
    active.reverse();

    Ok(Deliveries {
        active,
        history: if history_days == 0 {
            Vec::new()
        } else {
            select(
                connection,
                "hidden = 0 AND state != 'snoozed' AND event_id != '' AND remind_at > CAST(?1 AS INTEGER)",
                &(now - TimeDelta::days(history_days))
                    .timestamp()
                    .to_string(),
            )?
        },
    })
}

pub fn dismiss(connection: &Connection, id: &str) -> Result<()> {
    connection.execute(
        "UPDATE reminder_deliveries SET state = 'dismissed', snoozed_until = NULL, unread = 0
         WHERE id = ?1",
        [id],
    )?;
    Ok(())
}

pub fn snooze(connection: &Connection, id: &str, until: DateTime<Utc>) -> Result<()> {
    let snoozed = connection.execute(
        "UPDATE reminder_deliveries SET state = 'snoozed', snoozed_until = ?2, unread = 0
         WHERE id = ?1",
        params![id, until.timestamp()],
    )?;

    if snoozed == 0 {
        return Err(Error::NotFound);
    }
    Ok(())
}

pub fn mark_read(connection: &Connection) -> Result<()> {
    connection.execute("UPDATE reminder_deliveries SET unread = 0", [])?;
    Ok(())
}

pub fn clear(connection: &Connection, id: Option<&str>) -> Result<()> {
    connection.execute(
        "UPDATE reminder_deliveries SET hidden = 1, unread = 0 WHERE ?1 IS NULL OR id = ?1",
        [id],
    )?;
    Ok(())
}

pub fn insert_test(connection: &Connection, now: DateTime<Utc>) -> Result<()> {
    let start = now + TimeDelta::minutes(10);
    let text = |at: DateTime<Utc>| at.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string();

    connection.execute(
        "INSERT OR REPLACE INTO reminder_deliveries
         (id, event_id, calendar_id, title, all_day, starts_at, ends_at, remind_at, state, in_app)
         VALUES (?1, '', NULL, 'Test notification', 0, ?2, ?3, ?4, 'delivered', 1)",
        params![
            TEST,
            text(start),
            text(start + TimeDelta::hours(1)),
            now.timestamp()
        ],
    )?;
    Ok(())
}
