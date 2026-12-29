import { Plus } from "lucide-react";

import { useKeymap } from "../../../../app/keyboard/useKeymap";
import type { TasksController } from "../../hooks/useTasksController";
import { isFiltering } from "../../utils/taskFilter";

export function TaskListNew({ tasks: { ids, view, snapshot, run } }: { tasks: TasksController }) {
  const keys = useKeymap().hint("task.create");

  if (snapshot.status !== "ready" || view.view === "completed" || isFiltering(view.filter))
    return null;

  return (
    <button
      type="button"
      className="task-list__new"
      data-spaced={ids.length > 0 || undefined}
      onClick={() => run("task.create")}
    >
      <Plus className="size-icon-md" aria-hidden="true" />
      New task
      {keys && <kbd className="task-list__key">{keys}</kbd>}
    </button>
  );
}
