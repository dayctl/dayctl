use super::csv;
use super::model::{
    ImportPreview, ImportResult, OpenedImport, Problem, Refusal, Sample, TableOutline,
};
use super::table;
use super::table::{Mapping, TableLimits};
use super::xlsx;
use super::{
    Content, Entry, ImportState, Opened, SAMPLE_EVENTS, SAMPLE_PROBLEMS, SAMPLE_ROWS, calendar,
};
use crate::database::{Error, Result};
use crate::events::portable::{self, Match, Portable};
use crate::providers::icalendar::MAX_FEED_BYTES;
use chrono_tz::Tz;
use rusqlite::Connection;
use std::sync::PoisonError;

pub(super) fn open(state: &ImportState, bytes: &[u8], viewer: Tz) -> Result<OpenedImport> {
    if bytes.len() > MAX_FEED_BYTES {
        return Err(Refusal::TooLarge.into());
    }
    let limits = TableLimits::default();
    let (name, content) = if bytes.starts_with(b"PK\x03\x04") {
        (None, Content::Table(xlsx::parse(bytes, limits)?))
    } else {
        let text = std::str::from_utf8(bytes).map_err(|_| Refusal::Encoding)?;
        let start = text.trim_start_matches('\u{feff}').trim_start();
        if start
            .get(..15)
            .is_some_and(|start| start.eq_ignore_ascii_case("BEGIN:VCALENDAR"))
        {
            let (name, entries) = calendar(start.as_bytes(), viewer)?;
            (name, Content::Calendar(entries))
        } else {
            (None, Content::Table(csv::parse(text, limits)?))
        }
    };
    let table = match &content {
        Content::Calendar(_) => None,
        Content::Table(rows) => {
            let [headers, body @ ..] = rows.as_slice() else {
                return Err(Refusal::Unknown.into());
            };
            if headers.len() < 2 || body.is_empty() {
                return Err(Refusal::Unknown.into());
            }
            Some(TableOutline {
                headers: headers.clone(),
                rows: body.iter().take(SAMPLE_ROWS).cloned().collect(),
                mapping: Mapping::suggest(rows),
            })
        }
    };
    let token = uuid::Uuid::new_v4().to_string();
    *state.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(Opened {
        token: token.clone(),
        content,
    });
    Ok(OpenedImport { token, name, table })
}

pub(super) struct Plan {
    pub(super) ready: Vec<(Portable, Match)>,
    pub(super) problems: Vec<Problem>,
    pub(super) synced: bool,
}

pub(super) fn plan(
    state: &ImportState,
    connection: &Connection,
    token: &str,
    calendar_id: &str,
    mapping: Option<&Mapping>,
    viewer: Tz,
) -> Result<Plan> {
    let guard = state.0.lock().unwrap_or_else(PoisonError::into_inner);
    let opened = guard
        .as_ref()
        .filter(|opened| opened.token == token)
        .ok_or(Error::Invalid("Choose the file again."))?;
    let entries: Vec<Entry> = match &opened.content {
        Content::Calendar(entries) => entries.clone(),
        Content::Table(rows) => {
            let mapping = mapping
                .filter(|mapping| mapping.start.is_some())
                .ok_or(Error::Invalid("Choose the column with the start date."))?;
            rows.iter()
                .enumerate()
                .skip(1)
                .map(|(index, row)| {
                    table::read(row, mapping, viewer).map_err(|reason| Problem {
                        label: format!("Row {}", index + 1),
                        reason,
                    })
                })
                .collect()
        }
    };
    drop(guard);
    let synced = portable::is_synced(connection, calendar_id)?;
    let mut problems = Vec::new();
    let mut ready = Vec::new();
    for entry in entries {
        match entry.and_then(|portable| {
            portable.check(synced).map_err(|reason| Problem {
                label: portable.first(viewer).title,
                reason,
            })?;
            Ok(portable)
        }) {
            Ok(portable) => ready.push(portable),
            Err(problem) => problems.push(problem),
        }
    }
    let states = portable::matches(connection, calendar_id, &ready, viewer)?;
    Ok(Plan {
        ready: ready.into_iter().zip(states).collect(),
        problems,
        synced,
    })
}

pub(super) fn preview(plan: Plan, viewer: Tz) -> ImportPreview {
    let count = |state| {
        plan.ready
            .iter()
            .filter(|(_, found)| *found == state)
            .count()
    };
    let mut events: Vec<Sample> = plan
        .ready
        .iter()
        .map(|(portable, state)| {
            let first = portable.first(viewer);
            Sample {
                title: first.title,
                all_day: first.all_day,
                starts_at: first.starts_at,
                ends_at: first.ends_at,
                repeats: portable.repeats(),
                state: *state,
            }
        })
        .collect();
    events.sort_by(|left, right| left.starts_at.cmp(&right.starts_at));
    events.truncate(SAMPLE_EVENTS);
    ImportPreview {
        new_count: count(Match::New),
        existing_count: count(Match::Existing),
        similar_count: count(Match::Similar),
        guest_count: plan
            .ready
            .iter()
            .filter(|(portable, state)| portable.guests && *state != Match::Existing)
            .count(),
        skipped_count: plan.problems.len(),
        skipped: plan.problems.into_iter().take(SAMPLE_PROBLEMS).collect(),
        events,
        synced: plan.synced,
    }
}

pub(super) fn apply(
    connection: &mut Connection,
    calendar_id: &str,
    plan: Plan,
    include_similar: bool,
    confirmed_upload: bool,
    viewer: Tz,
) -> Result<ImportResult> {
    if plan.synced && !confirmed_upload {
        return Err(Error::Invalid(
            "Confirm that these events may be sent to the calendar's provider.",
        ));
    }
    let chosen: Vec<&Portable> = plan
        .ready
        .iter()
        .filter(|(_, state)| *state == Match::New || (include_similar && *state == Match::Similar))
        .map(|(portable, _)| portable)
        .collect();
    portable::insert(connection, calendar_id, &chosen, viewer)?;
    Ok(ImportResult {
        imported: chosen.len(),
        skipped: plan.ready.len() + plan.problems.len() - chosen.len(),
    })
}
