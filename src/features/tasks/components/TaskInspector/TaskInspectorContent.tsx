import { memo, useDeferredValue } from "react";

import type { TasksController } from "../../hooks/useTasksController";
import type { Task } from "../../task.types";
import { TaskCheckbox } from "../TaskCheckbox";
import { INSPECTOR_ROW } from "./inspectorRow";
import { TaskInspectorTitle } from "./TaskInspectorTitle";
import { TaskNotes } from "./TaskNotes";
import { TaskProperties } from "./TaskProperties";
import { TaskSubtasks } from "./TaskSubtasks";
import "./TaskInspector.css";
import "./TaskInspectorHeading.css";

interface TaskInspectorContentProps {
  tasks: TasksController;
  taskId?: string;
}

export function TaskInspectorContent({ tasks, taskId }: TaskInspectorContentProps) {
  return <TaskInspectorBody tasks={useDeferredValue(tasks)} taskId={taskId} />;
}

const TaskInspectorBody = memo(function TaskInspectorBody({
  tasks,
  taskId,
}: TaskInspectorContentProps) {
  const { index, selection } = tasks;
  const task = index.data.tasks.get(taskId ?? selection.cursor ?? "");

  if (!taskId && selection.targets.length > 1) {
    return (
      <p className="task-inspector__empty" role="status">
        {selection.targets.length} tasks selected
      </p>
    );
  }
  if (!task) return <p className="task-inspector__empty">Select a task to see its details.</p>;

  return <TaskInspectorTask key={task.id} tasks={tasks} task={task} />;
});

function TaskInspectorTask({ tasks, task }: { tasks: TasksController; task: Task }) {
  const { index, actions, inspector, notice, store } = tasks;
  const parent = index.data.tasks.get(task.parentId ?? "");

  return (
    <div className="task-inspector__content">
      {parent && (
        <button
          type="button"
          className="task-inspector__parent"
          onClick={() => tasks.selection.place(parent.id, false)}
        >
          {parent.title}
        </button>
      )}
      <div {...INSPECTOR_ROW} className="task-inspector__row task-inspector__heading">
        <TaskCheckbox task={task} onToggle={tasks.toggle} />
        <TaskInspectorTitle
          task={task}
          focusRequest={inspector.focusRequest}
          takeFocusRequest={inspector.takeFocusRequest}
          onSave={(title) => actions.edit([task.id], { title }, "Rename")}
          onLeave={() => document.getElementById(`task-${task.id}`)?.focus()}
        />
      </div>
      {!parent && <TaskProperties tasks={tasks} task={task} />}
      <div {...INSPECTOR_ROW}>
        <TaskNotes
          task={task}
          onSave={(notes) => actions.edit([task.id], { notes }, "Notes")}
          onOpenLink={(url) => {
            store
              .openLink(task.id, url)
              .catch(() => notice.show({ title: "Unable to open this link." }));
          }}
        />
      </div>
      {!parent && <TaskSubtasks tasks={tasks} task={task} />}
    </div>
  );
}
