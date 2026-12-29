use std::collections::BTreeSet;

use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use super::model::{Task, TaskChange, TaskList, TaskTimeBlock};
use crate::database::{Error, Result};
use crate::events::validation::{is_calendar_date, normalize_timestamp, validate_id};

const TITLE_LIMIT: usize = 500;
const NOTES_LIMIT: usize = 20_000;
const LIST_NAME_LIMIT: usize = 200;
const TAG_LIMIT: usize = 50;
const TAGS_LIMIT: usize = 50;
const BLOCK_LIMIT: time::Duration = time::Duration::hours(24);

fn ensure(valid: bool, message: &'static str) -> Result<()> {
    valid.then_some(()).ok_or(Error::InvalidTask(message))
}

fn is_text(value: &str, limit: usize) -> bool {
    !value.is_empty() && value.trim() == value && value.encode_utf16().count() <= limit
}

pub fn is_tag(value: &str) -> bool {
    is_text(value, TAG_LIMIT) && !value.contains([',', '#']) && !value.contains(char::is_whitespace)
}

pub fn same_tag(first: &str, second: &str) -> bool {
    first.to_lowercase() == second.to_lowercase()
}

fn identifier(value: &str) -> Result<()> {
    validate_id(value).map_err(|_| Error::InvalidTask("Invalid task identifier."))
}

fn timestamp(value: &str) -> Result<()> {
    ensure(
        normalize_timestamp(value).is_ok_and(|normalized| normalized == value),
        "Invalid task date or time.",
    )
}

pub fn change(change: &TaskChange) -> Result<()> {
    change.lists.iter().try_for_each(list)?;
    change.tasks.iter().try_for_each(task)?;
    change.blocks.iter().try_for_each(block)?;
    [
        &change.removed_lists,
        &change.removed_tasks,
        &change.removed_blocks,
    ]
    .into_iter()
    .flatten()
    .try_for_each(|id| identifier(id))
}

fn list(list: &TaskList) -> Result<()> {
    identifier(&list.id)?;
    ensure(
        is_text(&list.name, LIST_NAME_LIMIT),
        "Enter a list name of up to 200 characters.",
    )?;
    let hex = list.color.strip_prefix('#').unwrap_or_default();
    ensure(
        hex.len() == 6 && hex.chars().all(|digit| digit.is_ascii_hexdigit()),
        "Choose a valid color.",
    )?;
    ensure(
        (1..=32).contains(&list.icon.len())
            && list
                .icon
                .chars()
                .all(|letter| letter.is_ascii_lowercase() || letter == '-'),
        "Choose a valid icon.",
    )?;
    ensure(list.position >= 0, "Invalid position.")
}

pub fn task(task: &Task) -> Result<()> {
    identifier(&task.id)?;
    task.list_id.as_deref().map(identifier).transpose()?;
    task.parent_id.as_deref().map(identifier).transpose()?;
    ensure(!task.title.trim().is_empty(), "Task title is required.")?;
    ensure(
        is_text(&task.title, TITLE_LIMIT),
        "Task title cannot exceed 500 characters.",
    )?;
    ensure(
        task.notes.encode_utf16().count() <= NOTES_LIMIT,
        "Notes cannot exceed 20000 characters.",
    )?;
    ensure(task.priority <= 3, "Choose a valid priority.")?;
    for date in [&task.due_date, &task.scheduled_date].into_iter().flatten() {
        ensure(is_calendar_date(date), "Invalid task date or time.")?;
    }
    ensure(
        !task.someday || task.scheduled_date.is_none(),
        "A Someday task cannot have a scheduled date.",
    )?;
    ensure(
        task.estimate_minutes
            .is_none_or(|minutes| (5..=1440).contains(&minutes)),
        "An estimate is between 5 minutes and 24 hours.",
    )?;
    let unique: BTreeSet<_> = task.tags.iter().map(|tag| tag.to_lowercase()).collect();
    ensure(
        task.tags.len() <= TAGS_LIMIT
            && unique.len() == task.tags.len()
            && task.tags.iter().all(|tag| is_tag(tag)),
        "Tags are single words of up to 50 characters.",
    )?;
    ensure(task.position >= 0, "Invalid position.")?;
    task.completed_at.as_deref().map(timestamp).transpose()?;
    timestamp(&task.created_at)?;
    timestamp(&task.updated_at)?;
    if task.parent_id.is_none() {
        return ensure(
            !task.completed_with_parent,
            "Only a subtask is completed with its task.",
        );
    }
    ensure(
        task.list_id.is_none()
            && !task.someday
            && task.priority == 0
            && task.due_date.is_none()
            && task.scheduled_date.is_none()
            && task.estimate_minutes.is_none()
            && task.tags.is_empty(),
        "A subtask only has a title, notes and completion.",
    )?;
    ensure(
        !task.completed_with_parent || task.completed_at.is_some(),
        "Only a completed subtask is completed with its task.",
    )
}

pub fn block(block: &TaskTimeBlock) -> Result<()> {
    identifier(&block.id)?;
    identifier(&block.task_id)?;
    timestamp(&block.starts_at)?;
    timestamp(&block.ends_at)?;
    let instant = |value: &str| {
        OffsetDateTime::parse(value, &Rfc3339)
            .map_err(|_| Error::InvalidTask("Invalid task date or time."))
    };
    let length = instant(&block.ends_at)? - instant(&block.starts_at)?;
    ensure(
        length.is_positive() && length <= BLOCK_LIMIT,
        "A time block lasts up to 24 hours.",
    )
}
