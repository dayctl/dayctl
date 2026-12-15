use std::collections::HashSet;

use serde_json::Value;

use crate::database::{Database, Result};
use crate::providers::{CalendarProvider, ProviderCredential, ProviderEvent};

use super::repository::SyncTarget;

const FETCH_LIMIT: usize = 25;

pub(super) fn series_of(events: &[ProviderEvent]) -> impl Iterator<Item = String> + '_ {
    events.iter().filter_map(|event| {
        serde_json::from_str::<Value>(&event.provider_payload).ok()?["recurringEventId"]
            .as_str()
            .map(str::to_owned)
    })
}

pub(super) fn refresh(
    database: &Database,
    provider: &dyn CalendarProvider,
    credential: &mut ProviderCredential,
    target: &SyncTarget,
    changed: &HashSet<String>,
) -> Result<()> {
    let missing: Vec<String> = database.with(|connection| {
        for id in changed {
            connection.execute(
                "DELETE FROM series_masters WHERE calendar_id = ?1 AND provider_event_id = ?2",
                [&target.calendar_id, id],
            )?;
        }
        let mut statement = connection.prepare(
            "SELECT DISTINCT json_extract(provider_payload, '$.recurringEventId') AS series
             FROM external_event_links
             WHERE calendar_id = ?1 AND series IS NOT NULL AND series NOT IN
               (SELECT provider_event_id FROM series_masters WHERE calendar_id = ?1)
             LIMIT ?2",
        )?;
        let ids = statement
            .query_map(
                rusqlite::params![target.calendar_id, FETCH_LIMIT as i64],
                |row| row.get(0),
            )?
            .collect::<rusqlite::Result<_>>()?;
        Ok(ids)
    })?;
    for id in missing {
        match provider.inspect_event(credential, &target.provider_calendar_id, &id) {
            Ok(Some(master)) => database.with(|connection| {
                connection.execute(
                    "INSERT OR REPLACE INTO series_masters
                     (calendar_id, provider_event_id, payload) VALUES (?1, ?2, ?3)",
                    [&target.calendar_id, &id, &master.provider_payload],
                )?;
                Ok(())
            })?,
            Ok(None) => {}
            Err(_) => break,
        }
    }
    Ok(())
}
