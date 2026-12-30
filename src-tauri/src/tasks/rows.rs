use std::collections::HashMap;

use rusqlite::{Connection, Row, ToSql};

use super::model::{Task, TaskTimeBlock};
use super::validation::same_tag;
use crate::database::Result;

pub const COLUMNS: &str = "tasks.id, list_id, parent_id, title, notes, priority, due_date, scheduled_date,
    someday, estimate_minutes, tasks.position, completed_at, completed_with_parent, created_at, updated_at";

pub fn task(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        list_id: row.get(1)?,
        parent_id: row.get(2)?,
        title: row.get(3)?,
        notes: row.get(4)?,
        priority: row.get(5)?,
        due_date: row.get(6)?,
        scheduled_date: row.get(7)?,
        someday: row.get(8)?,
        estimate_minutes: row.get(9)?,
        tags: Vec::new(),
        position: row.get(10)?,
        completed_at: row.get(11)?,
        completed_with_parent: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

pub fn block(row: &Row<'_>) -> rusqlite::Result<TaskTimeBlock> {
    Ok(TaskTimeBlock {
        id: row.get(0)?,
        task_id: row.get(1)?,
        starts_at: row.get(2)?,
        ends_at: row.get(3)?,
    })
}

pub fn collect<T>(
    connection: &Connection,
    sql: &str,
    parameters: &[&dyn ToSql],
    read: fn(&Row<'_>) -> rusqlite::Result<T>,
) -> Result<Vec<T>> {
    connection
        .prepare(sql)?
        .query_map(parameters, read)?
        .collect::<rusqlite::Result<_>>()
        .map_err(Into::into)
}

pub fn tag(row: &Row<'_>) -> rusqlite::Result<(String, String)> {
    Ok((row.get(0)?, row.get(1)?))
}

pub fn attach(tasks: &mut [Task], tags: Vec<(String, String)>) {
    let mut by_task: HashMap<String, Vec<String>> = HashMap::new();
    for (task, tag) in tags {
        let tags = by_task.entry(task).or_default();
        if !tags.iter().any(|other| same_tag(other, &tag)) {
            tags.push(tag);
        }
    }
    for task in tasks {
        task.tags = by_task.remove(&task.id).unwrap_or_default();
    }
}
