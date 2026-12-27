use std::collections::{BTreeMap, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};

use chrono::{DateTime, TimeDelta, Utc};
use chrono_tz::Tz;
use rusqlite::{Connection, OptionalExtension, params};

use super::alert::{Alert, alert};
use super::plan::{Agenda, LOOK_BACK, Reminder, reminders};
use super::settings::Settings;
use crate::database::{Database, Error, Result};

const REGISTERED_AHEAD: TimeDelta = TimeDelta::days(7);
const REGISTERED_MOST: usize = 60;
const REGISTRATION_LEAD: TimeDelta = TimeDelta::seconds(2);
const PUNCTUAL: TimeDelta = TimeDelta::minutes(2);
const LONGEST_SLEEP: TimeDelta = TimeDelta::hours(6);
const KEPT: TimeDelta = TimeDelta::days(2);

pub const TEST: &str = "test";
const SNOOZED: char = '~';

pub trait Notifier: Send + Sync {
    fn authorized(&self) -> bool;
    fn shows_in_app(&self, id: &str) -> bool;
    fn present(&self, alerts: &[Alert]) -> Vec<String>;
    fn withdraw(&self, ids: &[String]);
}

pub struct Context {
    pub now: DateTime<Utc>,
    pub viewer: Tz,
    pub started_at: DateTime<Utc>,
    pub register_again: bool,
}

#[derive(Debug, PartialEq)]
pub struct Outcome {
    pub wake_at: DateTime<Utc>,
    pub changed: bool,
}

struct Stored {
    state: String,
    snoozed_until: Option<i64>,
}

type Registered = BTreeMap<String, String>;

pub fn native_id(id: &str, snoozed_until: Option<i64>) -> String {
    match snoozed_until {
        Some(until) => format!("{id}{SNOOZED}{until}"),
        None => id.to_owned(),
    }
}

pub fn identity(native_id: &str) -> &str {
    native_id
        .split_once(SNOOZED)
        .map_or(native_id, |(id, _)| id)
}

fn evaluated(connection: &Connection) -> Result<Option<(i64, Registered)>> {
    let stored: Option<(i64, String)> = connection
        .query_row(
            "SELECT evaluated_at, registered FROM reminder_state WHERE id = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;

    Ok(stored.map(|(at, text)| (at, serde_json::from_str(&text).unwrap_or_default())))
}

fn deliveries(connection: &Connection) -> Result<HashMap<String, Stored>> {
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

fn deliver(connection: &Connection, due: &Reminder, state: &str, in_app: bool) -> Result<()> {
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

fn fingerprint(alert: &Alert) -> String {
    let mut hasher = DefaultHasher::new();
    alert.hash(&mut hasher);
    format!("{:x}", hasher.finish())
}

pub fn reconcile(
    database: &Database,
    notifier: &dyn Notifier,
    settings: &Settings,
    agenda: &Agenda,
    context: &Context,
) -> Result<Outcome> {
    let Context { now, viewer, .. } = *context;
    let native = settings.native && notifier.authorized();
    let planned = reminders(&agenda.events, settings.synced, viewer);
    let mut present = Vec::new();
    let mut withdraw = Vec::new();
    let mut changed = false;
    let mut wake_at = now + LONGEST_SLEEP;

    database.with(|connection| {
        let transaction = connection.transaction()?;
        let (since, mut registered) = match evaluated(&transaction)? {
            Some((at, registered)) => (
                DateTime::from_timestamp(at, 0)
                    .unwrap_or(now)
                    .clamp(now - LOOK_BACK, now),
                registered,
            ),
            None => (now, Registered::new()),
        };
        let stored = deliveries(&transaction)?;
        let mut desired = BTreeMap::new();

        for reminder in &planned {
            let earlier = stored.get(&reminder.id);
            let snoozed_until = earlier.and_then(|delivery| delivery.snoozed_until);
            let at = snoozed_until
                .and_then(|until| DateTime::from_timestamp(until, 0))
                .unwrap_or(reminder.at);

            if earlier.is_some() && snoozed_until.is_none() {
                continue;
            }
            let native_id = native_id(&reminder.id, snoozed_until);

            if at > now {
                wake_at = wake_at.min(at);
                let registrable = registered.contains_key(&native_id)
                    || (at > now + REGISTRATION_LEAD && desired.len() < REGISTERED_MOST);
                if native && at <= now + REGISTERED_AHEAD && registrable {
                    let alert = alert(&native_id, reminder.event, Some(at), at, settings, viewer);
                    desired.insert(native_id, alert);
                }
                continue;
            }
            if snoozed_until.is_none() && at <= since {
                continue;
            }

            let handed_over =
                registered.contains_key(&native_id) && (native || at < context.started_at);
            let late = now - at > PUNCTUAL;
            let missed = late && (!settings.notify_missed || reminder.event.end <= now);
            let shown_before = handed_over && at < context.started_at;
            let in_front = settings.in_app && !shown_before && notifier.shows_in_app(&native_id);

            changed = true;
            if missed && !handed_over {
                deliver(&transaction, reminder, "missed", false)?;
                continue;
            }
            let in_app = in_front || (settings.in_app && !native && !handed_over);

            deliver(&transaction, reminder, "delivered", in_app)?;
            if native && !in_app && !handed_over {
                present.push(alert(
                    &native_id,
                    reminder.event,
                    None,
                    now,
                    settings,
                    viewer,
                ));
            }
        }

        if agenda.complete {
            for (id, delivery) in &stored {
                if delivery.state == "snoozed" && !planned.iter().any(|reminder| reminder.id == *id)
                {
                    transaction.execute(
                        "UPDATE reminder_deliveries SET state = 'dismissed', snoozed_until = NULL,
                         unread = 0 WHERE id = ?1",
                        [id],
                    )?;
                    changed = true;
                }
            }
        }

        registered.retain(|id, _| {
            let kept = desired.contains_key(id);
            if !kept && !fired(id, &planned, now) {
                withdraw.push(id.clone());
            }
            kept
        });
        for (id, alert) in desired {
            let print = fingerprint(&alert);
            if context.register_again || registered.get(&id) != Some(&print) {
                registered.insert(id, print);
                present.push(alert);
            }
        }

        let forget = now - KEPT.max(TimeDelta::days(settings.history_days));
        transaction.execute(
            "DELETE FROM reminder_deliveries WHERE remind_at < ?1
             AND state != 'snoozed' AND ends_at < ?2",
            params![
                forget.timestamp(),
                forget.format("%Y-%m-%dT%H:%M:%S").to_string()
            ],
        )?;
        let text = serde_json::to_string(&registered).map_err(|_| Error::Storage)?;
        transaction.execute(
            "INSERT INTO reminder_state (id, evaluated_at, registered) VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET evaluated_at = excluded.evaluated_at,
             registered = excluded.registered",
            params![now.timestamp(), text],
        )?;
        transaction.commit()?;
        Ok(())
    })?;

    if !withdraw.is_empty() {
        notifier.withdraw(&withdraw);
    }
    if !present.is_empty() {
        let rejected = notifier.present(&present);

        if !rejected.is_empty() {
            present.retain(|alert| rejected.contains(&alert.id));
            database.with(|connection| reject(connection, &present, settings.in_app))?;
        }
    }
    Ok(Outcome { wake_at, changed })
}

fn reject(connection: &mut Connection, alerts: &[Alert], in_app: bool) -> Result<()> {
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

fn fired(native_id: &str, planned: &[Reminder], now: DateTime<Utc>) -> bool {
    match native_id.split_once(SNOOZED) {
        Some((_, until)) => until
            .parse()
            .is_ok_and(|until: i64| until <= now.timestamp()),
        None => planned
            .iter()
            .any(|reminder| reminder.id == native_id && reminder.at <= now),
    }
}
