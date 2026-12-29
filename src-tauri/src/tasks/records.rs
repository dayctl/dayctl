use rusqlite::{Transaction, params};

use super::model::{Task, TaskList, TaskTimeBlock};
use crate::database::{Error, Result};

pub fn exists(transaction: &Transaction<'_>, sql: &str, id: &str) -> Result<bool> {
    Ok(transaction
        .prepare(sql)?
        .query_row([id], |row| row.get(0))?)
}

pub fn save_list(transaction: &Transaction<'_>, list: &TaskList) -> Result<()> {
    let name = list.name.to_lowercase();
    let taken = transaction
        .prepare("SELECT name FROM task_lists WHERE id <> ?1")?
        .query_map([&list.id], |row| row.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .iter()
        .any(|other| other.to_lowercase() == name);
    if taken {
        return Err(Error::InvalidTask("A list with this name already exists."));
    }
    transaction
        .prepare(
            "INSERT INTO task_lists (id, name, color, icon, position) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color,
                icon = excluded.icon, position = excluded.position",
        )?
        .execute(params![
            list.id,
            list.name,
            list.color,
            list.icon,
            list.position
        ])?;
    Ok(())
}

pub fn save_task(transaction: &Transaction<'_>, task: &Task) -> Result<()> {
    if let Some(list) = &task.list_id
        && !exists(
            transaction,
            "SELECT EXISTS(SELECT 1 FROM task_lists WHERE id = ?1)",
            list,
        )?
    {
        return Err(Error::InvalidTask("This list no longer exists."));
    }
    if let Some(parent) = &task.parent_id {
        let top = "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND parent_id IS NULL)";
        let children = "SELECT EXISTS(SELECT 1 FROM tasks WHERE parent_id = ?1)";
        if !exists(transaction, top, parent)? || exists(transaction, children, &task.id)? {
            return Err(Error::InvalidTask("Subtasks have one level."));
        }
    }
    transaction
        .prepare(
            "INSERT INTO tasks (id, list_id, parent_id, title, notes, priority, due_date,
                scheduled_date, someday, estimate_minutes, position, completed_at,
                completed_with_parent, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
             ON CONFLICT(id) DO UPDATE SET list_id = excluded.list_id,
                parent_id = excluded.parent_id, title = excluded.title, notes = excluded.notes,
                priority = excluded.priority, due_date = excluded.due_date,
                scheduled_date = excluded.scheduled_date, someday = excluded.someday,
                estimate_minutes = excluded.estimate_minutes, position = excluded.position,
                completed_at = excluded.completed_at,
                completed_with_parent = excluded.completed_with_parent,
                updated_at = excluded.updated_at",
        )?
        .execute(params![
            task.id,
            task.list_id,
            task.parent_id,
            task.title,
            task.notes,
            task.priority,
            task.due_date,
            task.scheduled_date,
            task.someday,
            task.estimate_minutes,
            task.position,
            task.completed_at,
            task.completed_with_parent,
            task.created_at,
            task.updated_at,
        ])?;
    transaction
        .prepare("DELETE FROM task_tags WHERE task_id = ?1")?
        .execute([&task.id])?;
    let mut insert = transaction.prepare("INSERT INTO task_tags (task_id, tag) VALUES (?1, ?2)")?;
    for tag in &task.tags {
        insert.execute([&task.id, tag])?;
    }
    Ok(())
}

pub fn save_block(transaction: &Transaction<'_>, block: &TaskTimeBlock) -> Result<()> {
    let task = "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1)";
    if !exists(transaction, task, &block.task_id)? {
        return Err(Error::TaskNotFound);
    }
    transaction
        .prepare(
            "INSERT INTO task_time_blocks (id, task_id, starts_at, ends_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET task_id = excluded.task_id,
                starts_at = excluded.starts_at, ends_at = excluded.ends_at",
        )?
        .execute(params![
            block.id,
            block.task_id,
            block.starts_at,
            block.ends_at
        ])?;
    Ok(())
}
