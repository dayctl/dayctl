use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Task {
    pub id: String,
    pub list_id: Option<String>,
    pub parent_id: Option<String>,
    pub title: String,
    pub notes: String,
    pub priority: u8,
    pub due_date: Option<String>,
    pub scheduled_date: Option<String>,
    pub someday: bool,
    pub estimate_minutes: Option<u32>,
    pub tags: Vec<String>,
    pub position: i64,
    pub completed_at: Option<String>,
    pub completed_with_parent: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskTimeBlock {
    pub id: String,
    pub task_id: String,
    pub starts_at: String,
    pub ends_at: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TaskList {
    pub id: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub position: i64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct TaskPage {
    pub lists: Vec<TaskList>,
    pub tasks: Vec<Task>,
    pub blocks: Vec<TaskTimeBlock>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CompletedCursor {
    pub completed_at: String,
    pub id: String,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct TaskChange {
    pub lists: Vec<TaskList>,
    pub tasks: Vec<Task>,
    pub blocks: Vec<TaskTimeBlock>,
    pub removed_lists: Vec<String>,
    pub removed_tasks: Vec<String>,
    pub removed_blocks: Vec<String>,
}
