use chrono::{SecondsFormat, TimeDelta};
use rusqlite::{Connection, OptionalExtension, params};
use time::OffsetDateTime;
use uuid::Uuid;

use super::model::EventInput;
use super::projection;
use super::series::Series;
use super::validation::{format_timestamp, validate_untitled_event};
use crate::database::{Error, Result};
use crate::providers::{StoredMutation, StoredMutationV1};
use crate::recurrence::Schedule;

pub(super) const OCCURRENCE: &str = "json_extract(mutation, '$.mutation.kind') = 'occurrence'";

pub(super) fn waiting(connection: &Connection, event_id: &str) -> Result<bool> {
    connection
        .query_row(
            &format!(
                "SELECT EXISTS(SELECT 1 FROM sync_outbox WHERE event_id = ?1 AND {OCCURRENCE})"
            ),
            [event_id],
            |row| row.get(0),
        )
        .map_err(Into::into)
}

pub(super) fn queue(
    connection: &mut Connection,
    event_id: &str,
    original_start: &str,
    change: Option<EventInput>,
) -> Result<()> {
    let transaction = connection.transaction()?;
    let series = projection::series(&transaction)?
        .into_iter()
        .find(|series| series.id == event_id)
        .ok_or(Error::NotFound)?;
    let (original, previous) = occurrence(&series, original_start)?;
    let account_id: String = transaction
        .query_row(
            "SELECT account_id FROM calendars WHERE id = ?1 AND access_level IN ('owner', 'writer')",
            [&series.calendar_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(Error::Invalid("Calendar is not writable."))?;
    let change = change.map(validate_untitled_event).transpose()?;
    let queued: Option<String> = transaction
        .query_row(
            &format!(
                "SELECT id FROM sync_outbox WHERE event_id = ?1 AND {OCCURRENCE}
                 AND json_extract(mutation, '$.mutation.original_start') = ?2
                 AND status IN ('pending', 'retry', 'failed')"
            ),
            params![event_id, original_start],
            |row| row.get(0),
        )
        .optional()?;
    let mutation = StoredMutation::encode(StoredMutationV1::Occurrence {
        original_start: original_start.to_owned(),
        original,
        previous,
        change,
    })
    .map_err(|_| Error::Storage)?;
    let timestamp = format_timestamp(OffsetDateTime::now_utc());
    match queued {
        Some(id) => transaction.execute(
            "UPDATE sync_outbox SET mutation = ?2, status = 'pending', retry_after = NULL,
             updated_at = ?3 WHERE id = ?1",
            params![id, mutation, timestamp],
        )?,
        None => transaction.execute(
            "INSERT INTO sync_outbox (id, account_id, calendar_id, event_id, operation, mutation,
             status, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'update', ?5, 'pending', ?6, ?6)",
            params![
                Uuid::new_v4().to_string(),
                account_id,
                series.calendar_id,
                event_id,
                mutation,
                timestamp
            ],
        )?,
    };

    transaction.commit()?;
    Ok(())
}

fn occurrence(series: &Series, original_start: &str) -> Result<(String, EventInput)> {
    let position = series
        .schedule
        .parse_position(original_start)
        .map_err(|_| Error::Invalid("Invalid occurrence position."))?;
    let (all_day, starts_at, ends_at) = match series.schedule {
        Schedule::AllDay { .. } => {
            let day = position.date();
            let end = day + series.schedule.duration();
            (true, day.to_string(), end.to_string())
        }
        Schedule::Timed { zone, .. } => {
            let start = zone.instant(position, chrono_tz::UTC);
            let text = |time: chrono::DateTime<chrono::Utc>| {
                time.to_rfc3339_opts(SecondsFormat::Millis, true)
            };
            let length: TimeDelta = series.schedule.duration();
            (false, text(start), text(start + length))
        }
    };
    Ok((
        starts_at.clone(),
        EventInput {
            calendar_id: None,
            title: series.details.title.clone(),
            all_day,
            starts_at,
            ends_at,
            location: series.details.location.clone(),
            description: series.details.description.clone(),
        },
    ))
}
