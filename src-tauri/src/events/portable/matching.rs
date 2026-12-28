use super::super::model::EventInput;
use super::super::repository;
use super::super::series_rows::load;
use super::gathering::OWN_UID;
use super::insertion::series_ids;
use super::{Portable, as_input};
use crate::database::{Error, Result};
use rusqlite::{Connection, OptionalExtension};
use std::collections::HashSet;

#[derive(Clone, Copy, Debug, Eq, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Match {
    New,
    Existing,
    Similar,
}

pub(super) struct Known {
    uids: HashSet<String>,
    similar: HashSet<(String, String, String)>,
}

pub(super) fn likeness(input: &EventInput) -> (String, String, String) {
    (
        input.title.trim().to_lowercase(),
        input.starts_at.clone(),
        input.ends_at.clone(),
    )
}

pub(super) fn resource_uid(ical: &str) -> Option<String> {
    let unfolded = ical.replace("\r\n ", "").replace("\r\n\t", "");
    unfolded
        .lines()
        .find_map(|line| line.strip_prefix("UID:"))
        .map(|uid| uid.trim().to_owned())
}

pub(super) fn known(
    connection: &Connection,
    calendar_id: &str,
    viewer: chrono_tz::Tz,
) -> Result<Known> {
    let mut found = Known {
        uids: HashSet::new(),
        similar: HashSet::new(),
    };
    for event in repository::of_calendar(connection, calendar_id)? {
        found.uids.insert(format!("{}{OWN_UID}", event.id));
        found.similar.insert(likeness(&event.content));
    }
    for id in series_ids(connection, calendar_id)? {
        found.uids.insert(format!("{id}{OWN_UID}"));
        if let Ok(series) = load(connection, &id) {
            found.similar.insert(likeness(&as_input(
                &series.details,
                &series.schedule,
                viewer,
            )));
        }
    }
    let mut statement = connection.prepare(
        "SELECT i.uid FROM imported_events i WHERE i.calendar_id = ?1
         AND (EXISTS (SELECT 1 FROM events e WHERE e.id = i.event_id AND e.deleted_at IS NULL)
           OR EXISTS (SELECT 1 FROM event_series s WHERE s.id = i.event_id))",
    )?;
    for uid in statement.query_map([calendar_id], |row| row.get::<_, String>(0))? {
        found.uids.insert(uid?);
    }
    let mut statement = connection.prepare(
        "SELECT json_extract(provider_payload, '$.iCalUID'), json_extract(provider_payload, '$.ical')
         FROM external_event_links WHERE calendar_id = ?1",
    )?;
    let rows = statement.query_map([calendar_id], |row| {
        Ok((
            row.get::<_, Option<String>>(0)?,
            row.get::<_, Option<String>>(1)?,
        ))
    })?;
    for row in rows {
        let (uid, ical) = row?;
        found
            .uids
            .extend(uid.or_else(|| resource_uid(&ical.unwrap_or_default())));
    }
    Ok(found)
}

pub fn matches(
    connection: &Connection,
    calendar_id: &str,
    items: &[Portable],
    viewer: chrono_tz::Tz,
) -> Result<Vec<Match>> {
    let mut known = known(connection, calendar_id, viewer)?;
    Ok(items
        .iter()
        .map(|item| {
            if !known.uids.insert(item.uid.clone()) {
                Match::Existing
            } else if known.similar.contains(&likeness(&item.first(viewer))) {
                Match::Similar
            } else {
                Match::New
            }
        })
        .collect())
}

pub fn is_synced(connection: &Connection, calendar_id: &str) -> Result<bool> {
    connection
        .query_row(
            "SELECT source != 'local' FROM calendars
             WHERE id = ?1 AND access_level IN ('owner', 'writer') AND sync_enabled = 1",
            [calendar_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::Invalid("Calendar is not writable."))
}
