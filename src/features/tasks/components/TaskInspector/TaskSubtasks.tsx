import { Plus } from "lucide-react";
import { useState } from "react";

import type { TasksController } from "../../hooks/useTasksController";
import type { Task } from "../../task.types";
import { TaskCheckbox } from "../TaskCheckbox";
import { TaskTitleField } from "../TaskTitleField";
import { INSPECTOR_ROW } from "./inspectorRow";
import "./TaskSubtasks.css";

export function TaskSubtasks({ tasks, task }: { tasks: TasksController; task: Task }) {
  const [adding, setAdding] = useState(false);
  const subtasks = tasks.index.children.get(task.id) ?? [];

  return (
    <section className="task-inspector__subtasks" aria-label="Subtasks">
      {subtasks.map((subtask) => (
        <div
          key={subtask.id}
          {...INSPECTOR_ROW}
          className="task-inspector__row task-inspector__subtask"
        >
          <TaskCheckbox task={subtask} onToggle={tasks.toggle} />
          <button
            type="button"
            data-completed={subtask.completedAt !== null || undefined}
            onClick={() => {
              if (!tasks.visible) return tasks.reveal(subtask.id);
              tasks.view.setExpandedTask(task.id, true);
              tasks.selection.place(subtask.id, false);
            }}
          >
            {subtask.title}
          </button>
        </div>
      ))}
      {adding ? (
        <div className="task-inspector__subtask">
          <span className="ds-check-ring" aria-hidden="true" />
          <TaskTitleField
            label="New subtask"
            placeholder="New subtask"
            onCommit={(title, next) => {
              tasks.actions.create({ title, parentId: task.id });
              return next;
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : (
        <div {...INSPECTOR_ROW}>
          <button type="button" className="task-inspector__add" onClick={() => setAdding(true)}>
            <Plus className="size-icon-md" aria-hidden="true" />
            Add subtask
          </button>
        </div>
      )}
    </section>
  );
}
