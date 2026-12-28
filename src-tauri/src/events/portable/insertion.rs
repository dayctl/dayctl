use super::super::repository;
use super::super::series::{self};
use super::matching::is_synced;
use super::{Portable, PortableContent, as_input};
use crate::database::{Error, Result};
use crate::providers::NewRecurrence;
use crate::recurrence::{Schedule, Zone};
use rusqlite::{Connection, params};

pub fn insert(
    connection: &mut Connection,
    calendar_id: &str,
    items: &[&Portable],
    viewer: chrono_tz::Tz,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let synced = is_synced(&transaction, calendar_id)?;
    for item in items {
        let id = match &item.content {
            PortableContent::Event(input) => {
                repository::create_copy(&transaction, calendar_id, input.clone(), None)?.id
            }
            PortableContent::Series(input, exceptions) if !synced => {
                series::insert(&transaction, calendar_id, (**input).clone(), exceptions)?
            }
            PortableContent::Series(input, _) => {
                let rule = input.recurrence.rule.as_ref().ok_or(Error::Storage)?;
                let time_zone = match input.schedule {
                    Schedule::Timed {
                        zone: Zone::Named(zone),
                        ..
                    } => zone.name(),
                    Schedule::Timed {
                        zone: Zone::Floating,
                        ..
                    } => viewer.name(),
                    _ => "UTC",
                };
                let recurrence = NewRecurrence {
                    rules: vec![format!("RRULE:{rule}")],
                    time_zone: time_zone.to_owned(),
                };
                let first = as_input(&input.details, &input.schedule, viewer);
                repository::create_copy(&transaction, calendar_id, first, Some(recurrence))?.id
            }
        };
        transaction.execute(
            "INSERT INTO imported_events (calendar_id, uid, event_id) VALUES (?1, ?2, ?3)
             ON CONFLICT(calendar_id, uid) DO UPDATE SET event_id = excluded.event_id",
            params![calendar_id, item.uid, id],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

pub(super) fn series_ids(connection: &Connection, calendar_id: &str) -> Result<Vec<String>> {
    connection
        .prepare("SELECT id FROM event_series WHERE calendar_id = ?1 ORDER BY id")?
        .query_map([calendar_id], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}
