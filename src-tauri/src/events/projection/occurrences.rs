use super::super::model::EventInput;
use super::instant;
use super::queued::State;
use crate::database::Result;
use crate::providers::EventField;
use chrono::{DateTime, SecondsFormat};
use rusqlite::{Connection, OptionalExtension};

pub(super) struct Instance {
    pub(super) calendar_id: String,
    pub(super) master_id: String,
    pub(super) original: i64,
}

/// The imported occurrence of a series that was just created, if it is here.
pub(super) fn created_occurrence<'a>(
    connection: &Connection,
    state: &'a State,
    series_event_id: &str,
    original: &str,
) -> Result<Option<&'a String>> {
    let master_id: Option<String> = connection
        .query_row(
            "SELECT provider_event_id FROM external_event_links WHERE event_id = ?1",
            [series_event_id],
            |row| row.get(0),
        )
        .optional()?;
    let original = instant(original);
    Ok(master_id.and_then(|master_id| {
        state
            .instances
            .iter()
            .find(|(_, instance)| {
                instance.master_id == master_id && Some(instance.original) == original
            })
            .map(|(id, _)| id)
    }))
}

pub(super) fn overlay(
    target: &mut EventInput,
    edit: &EventInput,
    changed: Option<&[EventField]>,
    previous_starts_at: &str,
) {
    let includes = |field| changed.is_none_or(|changed| changed.contains(&field));
    if includes(EventField::Title) {
        target.title.clone_from(&edit.title);
    }
    if includes(EventField::Description) {
        target.description.clone_from(&edit.description);
    }
    if includes(EventField::Location) {
        target.location.clone_from(&edit.location);
    }
    if !includes(EventField::Time) || edit.all_day || target.all_day {
        return;
    }
    let parse = |text: &str| DateTime::parse_from_rfc3339(text).ok();
    let (Some(start), Some(end), Some(previous), Some(own)) = (
        parse(&edit.starts_at),
        parse(&edit.ends_at),
        parse(previous_starts_at),
        parse(&target.starts_at),
    ) else {
        return;
    };
    let moved = own + (start - previous);
    let text = |value: DateTime<chrono::FixedOffset>| {
        value.to_utc().to_rfc3339_opts(SecondsFormat::Millis, true)
    };
    target.starts_at = text(moved);
    target.ends_at = text(moved + (end - start));
}
