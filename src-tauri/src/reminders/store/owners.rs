use super::super::alarms;
use super::series::occurrences;
use super::{CREATED_RESOURCE, Reminders, SeriesReminders, local, read};
use crate::database::Result;
use crate::events::model::Event;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;

pub(super) struct Link {
    pub(super) calendar_id: String,
    pub(super) provider_id: String,
    pub(super) master_id: Option<String>,
    pub(super) reminders: Option<String>,
    pub(super) defaults: Option<String>,
    pub(super) resource: Option<String>,
}

pub(super) fn link(connection: &Connection, event_id: &str) -> Result<Option<Link>> {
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

pub(super) fn sibling_resource(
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

pub(super) fn provider(connection: &Connection, link: &Link) -> Result<Reminders> {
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

pub(super) fn provider_series(calendar_id: &str, master_id: &str) -> String {
    let master_id = master_id
        .strip_suffix(CREATED_RESOURCE)
        .unwrap_or(master_id);

    format!("{calendar_id}/{master_id}")
}

pub(super) fn simple(id: &str) -> String {
    id.replace('-', "")
}

pub(super) fn series_owner(connection: &Connection, event_id: &str) -> Result<String> {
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

pub(super) fn of_event(connection: &Connection, event: &Event) -> Result<Reminders> {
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
