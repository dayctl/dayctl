mod removal;
pub use removal::delete_scoped;

use super::super::model::{Event, EventInput};
use super::super::validation::{format_timestamp, validate_edit, validate_id};
use super::movement::{Movement, enqueue_move, movement};
use super::outbox::enqueue_remote;
use super::permissions::{ensure_editable_event, ensure_writable_calendar};
use super::{find, read};
use crate::database::Result;
use crate::providers::{EventField, NewRecurrence, SeriesChange, SeriesScope, StoredMutationV1};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;

#[derive(Default)]
pub struct SeriesEdit {
    pub scope: Option<SeriesScope>,

    pub rules: Option<Vec<String>>,

    pub recurrence: Option<NewRecurrence>,
}

pub fn update_scoped(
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
    let movement = movement(
        connection,
        id,
        &old_calendar_id,
        calendar_id,
        scope.is_some(),
    )?;
    let calendar_id = match movement {
        Movement::Remote { .. } | Movement::Queued => old_calendar_id.as_str(),
        _ => calendar_id,
    };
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
    .collect::<Vec<_>>();
    let only_moves = matches!(movement, Movement::Remote { .. } | Movement::Queued)
        && changed.is_empty()
        && scope.is_none();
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
    if !only_moves {
        enqueue_remote(
            &transaction,
            id,
            calendar_id,
            "update",
            mutation,
            etag.as_deref(),
        )?;
    }
    if let Movement::Remote { destination } = movement {
        enqueue_move(
            &transaction,
            id,
            &old_calendar_id,
            &destination,
            etag.as_deref(),
        )?;
    }
    transaction.commit()?;
    Ok(saved)
}
