use rusqlite::{Connection, params};

use super::model::{CompletedCursor, Task, TaskList, TaskPage};
use super::rows::{COLUMNS, attach, block, collect, tag, task};
use crate::database::Result;
use crate::events::range_request::RangeRequest;
use crate::events::validation::format_timestamp;
use crate::recurrence::Limits;

pub const COMPLETED_PAGE: usize = 100;

const OPEN: &str = "completed_at IS NULL
    OR parent_id IN (SELECT id FROM tasks WHERE completed_at IS NULL)";

const FINISHED: &str = "completed_at IS NOT NULL
    AND (parent_id IS NULL OR parent_id IN (SELECT id FROM tasks WHERE completed_at IS NULL))";

pub fn open(connection: &mut Connection) -> Result<TaskPage> {
    let transaction = connection.transaction()?;
    let lists = collect(
        &transaction,
        "SELECT id, name, color, icon, position FROM task_lists ORDER BY position, id",
        &[],
        |row| {
            Ok(TaskList {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                icon: row.get(3)?,
                position: row.get(4)?,
            })
        },
    )?;
    let mut tasks = collect(
        &transaction,
        &format!("SELECT {COLUMNS} FROM tasks WHERE {OPEN}"),
        &[],
        task,
    )?;
    attach(
        &mut tasks,
        collect(
            &transaction,
            "SELECT task_id, tag FROM task_tags JOIN tasks ON tasks.id = task_id
             WHERE completed_at IS NULL ORDER BY task_id, tag",
            &[],
            tag,
        )?,
    );
    let blocks = collect(
        &transaction,
        "SELECT task_time_blocks.id, task_id, starts_at, ends_at FROM task_time_blocks
         JOIN tasks ON tasks.id = task_id WHERE completed_at IS NULL",
        &[],
        block,
    )?;
    Ok(TaskPage {
        lists,
        tasks,
        blocks,
    })
}

fn details(connection: &Connection, tasks: Vec<Task>) -> Result<TaskPage> {
    let mut page = TaskPage::default();
    for mut entry in tasks {
        let mut related = Vec::new();
        if entry.parent_id.is_none() {
            related = collect(
                connection,
                &format!("SELECT {COLUMNS} FROM tasks WHERE parent_id = ?1"),
                &[&entry.id],
                task,
            )?;
        }
        let tags = collect(
            connection,
            "SELECT task_id, tag FROM task_tags WHERE task_id = ?1 ORDER BY tag",
            &[&entry.id],
            tag,
        )?;
        attach(std::slice::from_mut(&mut entry), tags);
        page.blocks.extend(collect(
            connection,
            "SELECT id, task_id, starts_at, ends_at FROM task_time_blocks WHERE task_id = ?1",
            &[&entry.id],
            block,
        )?);
        page.tasks.push(entry);
        page.tasks.append(&mut related);
    }
    Ok(page)
}

pub fn completed(
    connection: &mut Connection,
    query: Option<&str>,
    before: Option<&CompletedCursor>,
) -> Result<TaskPage> {
    let transaction = connection.transaction()?;
    let wanted: Vec<String> = query
        .unwrap_or_default()
        .split_whitespace()
        .map(str::to_lowercase)
        .collect();
    let mut found = Vec::new();
    {
        let mut statement = transaction.prepare(&format!(
            "SELECT {COLUMNS} FROM tasks WHERE {FINISHED}
             AND (?1 IS NULL OR (completed_at, id) < (?1, ?2))
             ORDER BY completed_at DESC, id DESC"
        ))?;
        let cursor = before.map(|cursor| (&cursor.completed_at, &cursor.id));
        let mut rows = statement.query(params![
            cursor.map(|value| value.0),
            cursor.map(|value| value.1)
        ])?;
        while let Some(row) = rows.next()? {
            let entry = task(row)?;
            let text = || format!("{}\n{}", entry.title, entry.notes).to_lowercase();
            if wanted.is_empty() || {
                let text = text();
                wanted.iter().all(|word| text.contains(word))
            } {
                found.push(entry);
            }
            if found.len() == COMPLETED_PAGE {
                break;
            }
        }
    }
    details(&transaction, found)
}

pub fn range(connection: &mut Connection, request: &RangeRequest) -> Result<TaskPage> {
    let window = request.window(&Limits::default())?;
    let transaction = connection.transaction()?;
    let instant = |value: chrono::DateTime<chrono::Utc>| {
        time::OffsetDateTime::from_unix_timestamp(value.timestamp())
            .map(format_timestamp)
            .map_err(|_| crate::database::Error::InvalidRange("Invalid date range."))
    };
    let earliest = instant(window.start - chrono::Duration::hours(24))?;
    let (start, end) = (instant(window.start)?, instant(window.end)?);
    let tasks = collect(
        &transaction,
        &format!(
            "SELECT {COLUMNS} FROM tasks WHERE completed_at IS NOT NULL AND id IN (
                SELECT task_id FROM task_time_blocks
                WHERE starts_at >= ?1 AND starts_at < ?3 AND ends_at > ?2)"
        ),
        &[&earliest, &start, &end],
        task,
    )?;
    details(&transaction, tasks)
}

pub fn has_link(connection: &Connection, id: &str, url: &str) -> Result<bool> {
    let notes: Vec<String> = collect(
        connection,
        "SELECT notes FROM tasks WHERE id = ?1",
        &[&id],
        |row| row.get(0),
    )?;
    Ok(notes.iter().any(|notes| notes.contains(url)))
}
