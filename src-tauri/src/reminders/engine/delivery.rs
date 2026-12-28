use super::super::alert::Alert;
use super::super::plan::Reminder;
use super::model::Stored;
use super::{SNOOZED, identity};
use crate::database::{Error, Result};
use chrono::{DateTime, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::{BTreeMap, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};

pub(super) type Registered = BTreeMap<String, String>;

pub(super) fn evaluated(connection: &Connection) -> Result<Option<(i64, Registered)>> {
    let stored: Option<(i64, String)> = connection
        .query_row(
            "SELECT evaluated_at, registered FROM reminder_state WHERE id = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;

    Ok(stored.map(|(at, text)| (at, serde_json::from_str(&text).unwrap_or_default())))
}

pub(super) fn deliveries(connection: &Connection) -> Result<HashMap<String, Stored>> {
    let mut statement =
        connection.prepare("SELECT id, state, snoozed_until FROM reminder_deliveries")?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                Stored {
                    state: row.get(1)?,
                    snoozed_until: row.get(2)?,
                },
            ))
        })?
        .collect::<rusqlite::Result<_>>()?;

    Ok(rows)
}

pub(super) fn deliver(
    connection: &Connection,
    due: &Reminder,
    state: &str,
    in_app: bool,
) -> Result<()> {
    let event = due.event;

    connection.execute(
        "INSERT INTO reminder_deliveries
         (id, event_id, calendar_id, title, all_day, starts_at, ends_at, remind_at, state, in_app)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(id) DO UPDATE SET state = excluded.state, in_app = excluded.in_app,
         title = excluded.title, snoozed_until = NULL, unread = 1, hidden = 0",
        params![
            due.id,
            event.event_id,
            (!event.calendar_id.is_empty()).then_some(&event.calendar_id),
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            due.at.timestamp(),
            state,
            in_app,
        ],
    )?;
    Ok(())
}

pub(super) fn fingerprint(alert: &Alert) -> String {
    let mut hasher = DefaultHasher::new();
    alert.hash(&mut hasher);
    format!("{:x}", hasher.finish())
}

pub(super) fn reject(connection: &mut Connection, alerts: &[Alert], in_app: bool) -> Result<()> {
    let transaction = connection.transaction()?;
    let (_, mut registered) = evaluated(&transaction)?.unwrap_or_default();

    for alert in alerts {
        registered.remove(&alert.id);
        if alert.at.is_none() {
            transaction.execute(
                "UPDATE reminder_deliveries SET in_app = ?2, state = ?3
                 WHERE id = ?1 AND state = 'delivered'",
                params![
                    identity(&alert.id),
                    in_app,
                    if in_app { "delivered" } else { "missed" },
                ],
            )?;
        }
    }
    transaction.execute(
        "UPDATE reminder_state SET registered = ?1 WHERE id = 1",
        [serde_json::to_string(&registered).map_err(|_| Error::Storage)?],
    )?;
    transaction.commit()?;
    Ok(())
}

pub(super) fn fired(native_id: &str, planned: &[Reminder], now: DateTime<Utc>) -> bool {
    match native_id.split_once(SNOOZED) {
        Some((_, until)) => until
            .parse()
            .is_ok_and(|until: i64| until <= now.timestamp()),
        None => planned
            .iter()
            .any(|reminder| reminder.id == native_id && reminder.at <= now),
    }
}
