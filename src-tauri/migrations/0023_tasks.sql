CREATE TABLE task_lists (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    color TEXT NOT NULL CHECK (length(color) = 7),
    icon TEXT NOT NULL CHECK (length(icon) BETWEEN 1 AND 32),
    position INTEGER NOT NULL CHECK (position >= 0)
) STRICT;

CREATE TABLE tasks (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    list_id TEXT REFERENCES task_lists(id) ON DELETE SET NULL,
    parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 500),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 20000),
    priority INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
    due_date TEXT CHECK (length(due_date) = 10),
    scheduled_date TEXT CHECK (length(scheduled_date) = 10),
    someday INTEGER NOT NULL DEFAULT 0 CHECK (someday IN (0, 1)),
    estimate_minutes INTEGER CHECK (estimate_minutes BETWEEN 5 AND 1440),
    position INTEGER NOT NULL CHECK (position >= 0),
    completed_at TEXT,
    completed_with_parent INTEGER NOT NULL DEFAULT 0 CHECK (completed_with_parent IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (someday = 0 OR scheduled_date IS NULL),
    CHECK (completed_with_parent = 0 OR (parent_id IS NOT NULL AND completed_at IS NOT NULL)),
    CHECK (parent_id IS NULL OR (parent_id <> id AND list_id IS NULL AND someday = 0))
) STRICT;
CREATE INDEX tasks_open ON tasks(list_id, position) WHERE completed_at IS NULL;
CREATE INDEX tasks_completed ON tasks(completed_at, id) WHERE completed_at IS NOT NULL;
CREATE INDEX tasks_list ON tasks(list_id);
CREATE INDEX tasks_parent ON tasks(parent_id, position);

CREATE TRIGGER tasks_nesting_insert BEFORE INSERT ON tasks
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'task nesting')
    WHERE EXISTS (SELECT 1 FROM tasks WHERE id = NEW.parent_id AND parent_id IS NOT NULL);
END;
CREATE TRIGGER tasks_nesting_update BEFORE UPDATE OF parent_id ON tasks
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'task nesting')
    WHERE EXISTS (SELECT 1 FROM tasks WHERE id = NEW.parent_id AND parent_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM tasks WHERE parent_id = NEW.id);
END;

CREATE TABLE task_tags (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    tag TEXT NOT NULL COLLATE NOCASE CHECK (length(tag) BETWEEN 1 AND 50),
    PRIMARY KEY (task_id, tag)
) STRICT, WITHOUT ROWID;
CREATE INDEX task_tags_tag ON task_tags(tag);

CREATE TABLE task_time_blocks (
    id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL CHECK (ends_at > starts_at)
) STRICT;
CREATE INDEX task_time_blocks_start ON task_time_blocks(starts_at);
CREATE INDEX task_time_blocks_task ON task_time_blocks(task_id);
