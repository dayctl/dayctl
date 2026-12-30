use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, Transaction, TransactionBehavior};

use super::model::TaskChange;
use super::records::{exists, save_block, save_list, save_task};
use super::rows::{collect, tag};
use super::validation::{self, same_tag};
use crate::database::{Error, Result};

pub fn change(connection: &mut Connection, change: &TaskChange) -> Result<()> {
    validation::change(change)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;

    remove(
        &transaction,
        "DELETE FROM task_time_blocks WHERE id = ?1",
        &change.removed_blocks,
    )?;
    for list in &change.lists {
        save_list(&transaction, list)?;
    }
    let (top, nested): (Vec<_>, Vec<_>) = change
        .tasks
        .iter()
        .partition(|task| task.parent_id.is_none());
    for task in top.into_iter().chain(nested) {
        save_task(&transaction, task)?;
    }
    for block in &change.blocks {
        save_block(&transaction, block)?;
    }
    remove(
        &transaction,
        "DELETE FROM tasks WHERE id = ?1",
        &change.removed_tasks,
    )?;
    remove(
        &transaction,
        "DELETE FROM task_lists WHERE id = ?1",
        &change.removed_lists,
    )?;
    check_subtasks(&transaction, change)?;

    transaction.commit()?;
    Ok(())
}

fn remove(transaction: &Transaction<'_>, sql: &str, ids: &[String]) -> Result<()> {
    let mut statement = transaction.prepare(sql)?;
    for id in ids {
        statement.execute([id])?;
    }
    Ok(())
}

fn check_subtasks(transaction: &Transaction<'_>, change: &TaskChange) -> Result<()> {
    let touched: BTreeSet<_> = change
        .tasks
        .iter()
        .map(|task| task.parent_id.as_ref().unwrap_or(&task.id))
        .collect();
    let blocked = change
        .tasks
        .iter()
        .map(|task| &task.id)
        .chain(change.blocks.iter().map(|block| &block.task_id))
        .collect::<BTreeSet<_>>();
    for id in touched {
        let open = "SELECT EXISTS(SELECT 1 FROM tasks child JOIN tasks parent ON parent.id = child.parent_id
             WHERE parent.id = ?1 AND parent.completed_at IS NOT NULL AND child.completed_at IS NULL)";
        if exists(transaction, open, id)? {
            return Err(Error::InvalidTask("A completed task has no open subtasks."));
        }
    }
    for id in blocked {
        let nested = "SELECT EXISTS(SELECT 1 FROM tasks JOIN task_time_blocks ON task_id = tasks.id
             WHERE tasks.id = ?1 AND parent_id IS NOT NULL)";
        if exists(transaction, nested, id)? {
            return Err(Error::InvalidTask("A subtask cannot have time blocks."));
        }
    }
    Ok(())
}

pub fn rename_tag(connection: &mut Connection, from: &str, to: Option<&str>) -> Result<()> {
    if to.is_some_and(|tag| !validation::is_tag(tag)) {
        return Err(Error::InvalidTask(
            "Tags are single words of up to 50 characters.",
        ));
    }
    let transaction = connection.transaction()?;
    for (task, tags) in tasks_with_tag(&transaction, from)? {
        let mut delete =
            transaction.prepare("DELETE FROM task_tags WHERE task_id = ?1 AND tag = ?2")?;
        for tag in tags {
            if same_tag(&tag, from) || to.is_some_and(|to| same_tag(&tag, to)) {
                delete.execute([&task, &tag])?;
            }
        }
        if let Some(to) = to {
            transaction
                .prepare("INSERT INTO task_tags (task_id, tag) VALUES (?1, ?2)")?
                .execute([task.as_str(), to])?;
        }
    }
    transaction.commit()?;
    Ok(())
}

fn tasks_with_tag(
    transaction: &Transaction<'_>,
    wanted: &str,
) -> Result<BTreeMap<String, Vec<String>>> {
    let mut by_task: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (task, tag) in collect(transaction, "SELECT task_id, tag FROM task_tags", &[], tag)? {
        by_task.entry(task).or_default().push(tag);
    }
    by_task.retain(|_, tags| tags.iter().any(|tag| same_tag(tag, wanted)));
    Ok(by_task)
}
