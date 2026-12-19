use rusqlite::{Connection, OptionalExtension, Row, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::model::{Event, EventInput, ProviderOccurrence};
use super::projection;
use super::sync_state;
use super::validation::{
    format_timestamp, validate_edit, validate_event, validate_id, validate_untitled_event,
};
use crate::database::{Error, Result};
use crate::providers::{
    DecodedMutation, EventField, NewRecurrence, SeriesChange, SeriesScope, StoredMutation,
    StoredMutationV1,
};

macro_rules! columns {
    () => {
        concat!(
        "id, calendar_id, title, all_day, COALESCE(start_date, starts_at), COALESCE(end_date, ends_at), location, description, ",

        "COALESCE((SELECT json_extract(l.provider_payload, '$.locked') = 1 ",
        "OR json_extract(l.provider_payload, '$.eventType') IN ('birthday', 'fromGmail') ",
        "OR (json_extract(l.provider_payload, '$.organizer') IS NOT NULL ",
        "AND json_extract(l.provider_payload, '$.organizer.self') IS NOT 1 ",
        "AND json_extract(l.provider_payload, '$.guestsCanModify') IS NOT 1) ",
        "FROM external_event_links l WHERE l.event_id = events.id), 0), ",
        "(SELECT COALESCE(json_extract(l.provider_payload, '$.originalStartTime.dateTime'), ",
        "json_extract(l.provider_payload, '$.originalStartTime.date'), events.starts_at, events.start_date) ",
        "FROM external_event_links l WHERE l.event_id = events.id ",
        "AND json_extract(l.provider_payload, '$.recurringEventId') IS NOT NULL), ",
        "(SELECT l.etag FROM external_event_links l WHERE l.event_id = events.id)"
        )
    };
}

#[cfg(test)]
pub fn list(connection: &mut Connection) -> Result<Vec<Event>> {
    stored(connection, false)
}

/// Stored events. `drawn` leaves out the ones a queued series takes the place of.
pub(super) fn stored(connection: &Connection, drawn: bool) -> Result<Vec<Event>> {
    let mut statement = connection.prepare(concat!(
        "SELECT ",
        columns!(),
        " FROM events WHERE deleted_at IS NULL"
    ))?;
    let events = statement
        .query_map([], read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut events = events;
    projection::apply(connection, &mut events, drawn)?;
    stamp(connection, &mut events)?;

    Ok(events)
}

pub(super) fn list_between(
    connection: &Connection,
    starts: (&str, &str),
    dates: (&str, &str),
) -> Result<Vec<Event>> {
    let mut statement = connection.prepare(concat!(
        "SELECT ",
        columns!(),
        " FROM events WHERE deleted_at IS NULL AND (",
        "(all_day = 0 AND starts_at < ?2 AND ends_at > ?1) OR ",
        "(all_day = 1 AND start_date < ?4 AND end_date > ?3))"
    ))?;
    let events = statement
        .query_map(params![starts.0, starts.1, dates.0, dates.1], read)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut events = events;
    projection::apply(connection, &mut events, true)?;
    stamp(connection, &mut events)?;
    Ok(events)
}

fn stamp(connection: &Connection, events: &mut [Event]) -> Result<()> {
    let states = sync_state::all(connection)?;
    for event in events {
        event.sync_state = states.get(&event.id).copied();
    }
    Ok(())
}

pub fn create(connection: &mut Connection, input: EventInput) -> Result<Event> {
    create_recurring(connection, input, None)
}

pub(super) fn create_recurring(
    connection: &mut Connection,
    input: EventInput,
    recurrence: Option<NewRecurrence>,
) -> Result<Event> {
    let event = validate_event(input)?;
    let id = Uuid::new_v4().to_string();
    let calendar_id: String = event.calendar_id.clone().unwrap_or(connection
        .query_row(
            "SELECT id FROM calendars WHERE is_default = 1 AND access_level IN ('owner', 'writer')",
            [],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or_else(|| "local-personal".to_owned()));
    ensure_writable_calendar(connection, &calendar_id)?;

    let transaction = connection.transaction()?;
    ensure_writable_calendar(&transaction, &calendar_id)?;
    let saved = transaction.query_row(
        concat!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at, ",
            "location, description, created_at, updated_at) VALUES (?1, ?2, ",
            "?3, ?4, ",
            "IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5), IIF(?4, NULL, ?6), ",
            "?7, ?8, ?9, ?9) RETURNING ",
            columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ], read)?;
    let mutation = StoredMutationV1::Upsert {
        event,
        changed: None,
        recurrence,
        series: None,
    };
    enqueue_remote(&transaction, &id, &calendar_id, "create", mutation, None)?;
    transaction.commit()?;
    Ok(saved)
}

pub(crate) fn create_copy(
    transaction: &rusqlite::Transaction<'_>,
    calendar_id: &str,
    input: EventInput,
) -> Result<Event> {
    let mut event = validate_untitled_event(input)?;
    ensure_writable_calendar(transaction, calendar_id)?;
    event.calendar_id = Some(calendar_id.to_owned());
    let id = Uuid::new_v4().to_string();
    let saved = transaction.query_row(
        concat!(
            "INSERT INTO events (id, calendar_id, title, all_day, start_date, end_date, starts_at, ends_at, ",
            "location, description, created_at, updated_at) VALUES (?1, ?2, ",
            "?3, ?4, ",
            "IIF(?4, ?5, NULL), IIF(?4, ?6, NULL), IIF(?4, NULL, ?5), IIF(?4, NULL, ?6), ",
            "?7, ?8, ?9, ?9) RETURNING ", columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ],
        read,
    )?;
    let mutation = StoredMutationV1::upsert(event);
    enqueue_remote(transaction, &id, calendar_id, "create", mutation, None)?;
    Ok(saved)
}

pub fn update(connection: &mut Connection, id: &str, input: EventInput) -> Result<Event> {
    update_scoped(connection, id, input, SeriesEdit::default())
}

#[derive(Default)]
pub(super) struct SeriesEdit {
    pub(super) scope: Option<SeriesScope>,

    pub(super) rules: Option<Vec<String>>,

    pub(super) recurrence: Option<NewRecurrence>,
}

pub(super) fn update_scoped(
    connection: &mut Connection,
    id: &str,
    input: EventInput,
    series: SeriesEdit,
) -> Result<Event> {
    let SeriesEdit {
        scope,
        rules,
        recurrence,
    } = series;
    validate_id(id)?;
    let previous = find(connection, id)?;
    let old_calendar_id = previous.calendar_id;
    let previous = previous.content;
    let provider: bool = connection.query_row(
        "SELECT source != 'local' FROM calendars WHERE id = ?1",
        [&old_calendar_id],
        |row| row.get(0),
    )?;
    let untitled_allowed = provider || previous.title.is_empty();
    let event = validate_edit(input, &previous, untitled_allowed)?;
    let calendar_id = event
        .calendar_id
        .clone()
        .unwrap_or_else(|| old_calendar_id.clone());
    let calendar_id = calendar_id.as_str();
    if calendar_id != old_calendar_id {
        ensure_movable(connection, &old_calendar_id, calendar_id)?;
    }
    ensure_writable_calendar(connection, calendar_id)?;

    let transaction = connection.transaction()?;
    ensure_writable_calendar(&transaction, calendar_id)?;
    ensure_editable_event(&transaction, id)?;
    let saved = transaction.query_row(
        concat!(
            "UPDATE events SET calendar_id = ?2, title = ?3, all_day = ?4, ",
            "start_date = IIF(?4, ?5, NULL), end_date = IIF(?4, ?6, NULL), ",
            "starts_at = IIF(?4, NULL, ?5), ends_at = IIF(?4, NULL, ?6), ",
            "location = ?7, description = ?8, updated_at = ?9 WHERE id = ?1 RETURNING ",
            columns!()
        ),
        params![
            id,
            calendar_id,
            event.title,
            event.all_day,
            event.starts_at,
            event.ends_at,
            event.location,
            event.description,
            format_timestamp(OffsetDateTime::now_utc()),
        ],
        read,
    )?;
    let etag: Option<String> = transaction
        .query_row(
            "SELECT etag FROM external_event_links WHERE event_id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let changed = [
        (EventField::Title, event.title != previous.title),
        (
            EventField::Description,
            event.description != previous.description,
        ),
        (EventField::Location, event.location != previous.location),
        (
            EventField::Time,
            recurrence.is_some()
                || (event.all_day, &event.starts_at, &event.ends_at)
                    != (previous.all_day, &previous.starts_at, &previous.ends_at),
        ),
    ]
    .into_iter()
    .filter_map(|(field, differs)| differs.then_some(field))
    .collect();
    let mutation = StoredMutationV1::Upsert {
        series: scope.map(|scope| SeriesChange {
            scope,
            previous_starts_at: previous.starts_at,
            rules,
        }),
        changed: Some(changed),
        recurrence,
        event,
    };
    enqueue_remote(
        &transaction,
        id,
        calendar_id,
        "update",
        mutation,
        etag.as_deref(),
    )?;
    transaction.commit()?;
    Ok(saved)
}

fn ensure_movable(connection: &Connection, from: &str, to: &str) -> Result<()> {
    let local = |calendar: &str| -> Result<bool> {
        Ok(connection.query_row(
            "SELECT source = 'local' FROM calendars WHERE id = ?1",
            [calendar],
            |row| row.get(0),
        )?)
    };
    if !local(from)? || !local(to)? {
        return Err(Error::Invalid(
            "Events can only be moved between calendars on this Mac.",
        ));
    }
    Ok(())
}

pub fn delete(connection: &mut Connection, id: &str) -> Result<()> {
    delete_scoped(connection, id, None)
}

pub(super) fn delete_scoped(
    connection: &mut Connection,
    id: &str,
    series: Option<SeriesScope>,
) -> Result<()> {
    validate_id(id)?;

    let transaction = connection.transaction()?;
    let remote: Option<(String, Option<String>, Option<String>)> = transaction.query_row(
        "SELECT e.calendar_id, c.account_id, l.provider_event_id FROM events e
         JOIN calendars c ON c.id = e.calendar_id LEFT JOIN external_event_links l ON l.event_id = e.id
         WHERE e.id = ?1", [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).optional()?;
    let Some((calendar_id, account_id, provider_id)) = remote else {
        return Err(Error::NotFound);
    };
    ensure_writable_calendar(&transaction, &calendar_id)?;
    transaction.execute(
        "DELETE FROM sync_outbox WHERE event_id = ?1 AND (operation != 'create' AND status = 'failed'
         OR json_extract(mutation, '$.mutation.kind') = 'occurrence')",
        [id],
    )?;
    if let Some(account_id) = account_id {
        let provider_id = provider_id.unwrap_or_else(|| stable_provider_event_id(id));
        let etag: Option<String> = transaction
            .query_row(
                "SELECT etag FROM external_event_links WHERE event_id = ?1",
                [id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        let previous_starts_at = find(&transaction, id)?.content.starts_at;
        let mutation = StoredMutation::encode(StoredMutationV1::Delete {
            provider_event_id: Some(provider_id),
            series: series.map(|scope| SeriesChange {
                scope,
                previous_starts_at,
                rules: None,
            }),
        })
        .map_err(|_| Error::Storage)?;
        let timestamp = format_timestamp(OffsetDateTime::now_utc());
        transaction.execute(
            "UPDATE events SET deleted_at = ?2 WHERE id = ?1",
            params![id, timestamp],
        )?;
        mark_conflict_outdated(&transaction, id)?;
        transaction.execute("INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag, mutation, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'delete', ?5, ?6, 'pending', ?7, ?7)", params![Uuid::new_v4().to_string(), account_id, calendar_id, id, etag, mutation, timestamp])?;
    } else {
        transaction.execute("DELETE FROM events WHERE id = ?1", [id])?;
    }
    transaction.commit()?;
    Ok(())
}

pub(super) fn find(connection: &Connection, id: &str) -> Result<Event> {
    connection
        .query_row(
            concat!("SELECT ", columns!(), " FROM events WHERE id = ?1"),
            [id],
            read,
        )
        .optional()?
        .ok_or(Error::NotFound)
}

pub fn calendar_id_for_event(connection: &Connection, id: &str) -> Result<String> {
    connection
        .query_row(
            "SELECT calendar_id FROM events WHERE id = ?1",
            [id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::NotFound)
}

fn ensure_writable_calendar(connection: &Connection, calendar_id: &str) -> Result<()> {
    match connection.query_row(
        "SELECT access_level FROM calendars WHERE id = ?1 AND source IN ('local', 'google', 'caldav') AND access_level IN ('owner', 'writer')",
        [calendar_id],
        |row| row.get::<_, String>(0),
    ) {
        Ok(_) => Ok(()),
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            Err(Error::Invalid("Calendar is not writable."))
        }
        Err(error) => Err(error.into()),
    }
}

fn ensure_editable_event(connection: &Connection, id: &str) -> Result<()> {
    if find(connection, id)?.read_only {
        return Err(Error::Invalid(
            "This event can only be changed in the calendar it comes from.",
        ));
    }
    Ok(())
}

fn enqueue_remote(
    transaction: &rusqlite::Transaction<'_>,
    event_id: &str,
    calendar_id: &str,
    operation: &str,
    mut mutation: StoredMutationV1,
    etag: Option<&str>,
) -> Result<()> {
    let account_id: Option<String> = transaction.query_row(
        "SELECT account_id FROM calendars WHERE id = ?1 AND source != 'local' AND access_level IN ('owner', 'writer')",
        [calendar_id], |row| row.get(0),
    ).optional()?.flatten();
    let Some(account_id) = account_id else {
        return Ok(());
    };
    mark_conflict_outdated(transaction, event_id)?;
    let timestamp = format_timestamp(OffsetDateTime::now_utc());

    if operation == "update" && mutation.series().is_none() {
        let queued: Option<(String, String, String)> = transaction
            .query_row(
                "SELECT id, operation, mutation FROM sync_outbox WHERE event_id = ?1
                 AND operation IN ('create', 'update') AND status IN ('pending', 'retry', 'failed')
                 AND json_extract(mutation, '$.mutation.series') IS NULL
                 AND json_extract(mutation, '$.mutation.kind') = 'upsert'
                 ORDER BY operation = 'create' DESC LIMIT 1",
                [event_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()?;
        if let Some((id, queued_operation, raw)) = queued {
            merge(&mut mutation, &raw, &queued_operation)?;
            let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
            transaction.execute(
                "UPDATE sync_outbox SET mutation = ?2, status = 'pending', retry_after = NULL,
                 updated_at = ?3 WHERE id = ?1",
                params![id, mutation, timestamp],
            )?;
            return Ok(());
        }
    }
    let mutation = StoredMutation::encode(mutation).map_err(|_| Error::Storage)?;
    transaction.execute(
        "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, base_etag,
         mutation, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7,
         'pending', ?8, ?8)",
        params![
            Uuid::new_v4().to_string(),
            account_id,
            calendar_id,
            event_id,
            operation,
            etag,
            mutation,
            timestamp
        ],
    )?;
    Ok(())
}

fn merge(newer: &mut StoredMutationV1, queued: &str, operation: &str) -> Result<()> {
    let StoredMutationV1::Upsert {
        changed,
        recurrence,
        ..
    } = newer
    else {
        return Ok(());
    };
    let decoded = match StoredMutation::decode(queued).map_err(|_| Error::Storage)? {
        DecodedMutation::Versioned(mutation) => Some(*mutation),
        DecodedMutation::LegacyGoogle(_) => None,
    };
    let Some(StoredMutationV1::Upsert {
        changed: earlier,
        recurrence: queued_recurrence,
        ..
    }) = decoded
    else {
        *changed = None;
        return Ok(());
    };
    *recurrence = recurrence.take().or(queued_recurrence);
    match (changed.as_mut(), earlier) {
        (Some(changed), Some(earlier)) if operation == "update" => {
            for field in earlier {
                if !changed.contains(&field) {
                    changed.push(field);
                }
            }
        }
        _ => *changed = None,
    }
    Ok(())
}

fn mark_conflict_outdated(connection: &Connection, event_id: &str) -> Result<()> {
    connection.execute(
        "UPDATE sync_conflicts SET revision = ?2 WHERE event_id = ?1",
        params![event_id, Uuid::new_v4().to_string()],
    )?;
    Ok(())
}

fn stable_provider_event_id(event_id: &str) -> String {
    Uuid::parse_str(event_id)
        .map(|id| id.simple().to_string())
        .unwrap_or_default()
}

fn read(row: &Row) -> rusqlite::Result<Event> {
    Ok(Event {
        id: row.get(0)?,
        calendar_id: row.get(1)?,
        content: EventInput {
            calendar_id: None,
            title: row.get(2)?,
            all_day: row.get(3)?,
            starts_at: row.get(4)?,
            ends_at: row.get(5)?,
            location: row.get(6)?,
            description: row.get(7)?,
        },
        read_only: row.get(8)?,
        occurrence: row
            .get::<_, Option<String>>(9)?
            .map(|start| -> rusqlite::Result<_> {
                Ok(ProviderOccurrence {
                    series_id: row.get(0)?,
                    original_start: start.replace(['-', ':'], "").chars().take(15).collect(),
                    revision: row.get::<_, Option<String>>(10)?.unwrap_or_default(),
                    modified: false,
                    recurrence: None,
                    pending: false,
                    series_only: false,
                })
            })
            .transpose()?,
        sync_state: None,
    })
}
