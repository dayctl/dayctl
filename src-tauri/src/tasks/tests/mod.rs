use rusqlite::Connection;
use uuid::Uuid;

use super::model::{Task, TaskChange, TaskList, TaskTimeBlock};
use super::{reading, saving, validation};
use crate::database::{Error, migrations};

mod benchmark;
mod fixtures;
mod isolation;
mod reading_tests;
mod removal;
mod saving_tests;

const CREATED: &str = "2027-01-01T08:00:00.000Z";
const DONE: &str = "2027-01-05T08:00:00.000Z";

fn database() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    migrations::migrate(&mut connection, migrations::MIGRATIONS).unwrap();
    connection
}

fn task(title: &str) -> Task {
    Task {
        id: Uuid::new_v4().to_string(),
        list_id: None,
        parent_id: None,
        title: title.to_owned(),
        notes: String::new(),
        priority: 0,
        due_date: None,
        scheduled_date: None,
        someday: false,
        estimate_minutes: None,
        tags: Vec::new(),
        position: 1024,
        completed_at: None,
        completed_with_parent: false,
        created_at: CREATED.to_owned(),
        updated_at: CREATED.to_owned(),
    }
}

fn subtask(parent: &Task, title: &str) -> Task {
    Task {
        parent_id: Some(parent.id.clone()),
        ..task(title)
    }
}

fn done(task: &Task) -> Task {
    Task {
        completed_at: Some(DONE.to_owned()),
        completed_with_parent: task.parent_id.is_some(),
        ..task.clone()
    }
}

fn block(task: &Task, starts_at: &str, ends_at: &str) -> TaskTimeBlock {
    TaskTimeBlock {
        id: Uuid::new_v4().to_string(),
        task_id: task.id.clone(),
        starts_at: starts_at.to_owned(),
        ends_at: ends_at.to_owned(),
    }
}

fn list(name: &str) -> TaskList {
    TaskList {
        id: Uuid::new_v4().to_string(),
        name: name.to_owned(),
        color: "#336699".to_owned(),
        icon: "list".to_owned(),
        position: 0,
    }
}

fn tasks(tasks: &[&Task]) -> TaskChange {
    TaskChange {
        tasks: tasks.iter().map(|task| (*task).clone()).collect(),
        ..Default::default()
    }
}

fn save(connection: &mut Connection, change: TaskChange) {
    saving::change(connection, &change).unwrap();
}

fn refused(connection: &mut Connection, change: TaskChange) {
    let before = reading::open(connection).unwrap();
    assert!(saving::change(connection, &change).is_err());
    assert_eq!(reading::open(connection).unwrap(), before);
}
