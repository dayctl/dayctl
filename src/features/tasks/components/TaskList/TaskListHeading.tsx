import type { TasksController } from "../../hooks/useTasksController";
import { formatDayHeading } from "../../utils/taskDates";
import type { TaskGroup } from "../../utils/taskGroups";
import { TaskListIcon } from "../TaskListIcon";

interface TaskListHeadingProps {
  group: TaskGroup;
  tasks: TasksController;
}

export function TaskListHeading({ group, tasks }: TaskListHeadingProps) {
  const { index, view, open, run } = tasks;
  const { day } = group;
  const total = group.rows.filter(({ depth }) => depth === 0).length;
  const list = index.data.lists.get(group.listId ?? "");

  if (list) {
    return (
      <h2 className="task-list__heading">
        <button type="button" tabIndex={-1} onClick={() => open(`list:${list.id}`)}>
          <TaskListIcon list={list} className="size-icon-sm" />
          {list.name}
        </button>
        <span className="task-list__total">{total}</span>
      </h2>
    );
  }
  if (day) {
    const title = formatDayHeading(day, index.today);
    if (view.view === "completed") return <h2 className="task-list__heading">{title}</h2>;

    return (
      <h2 className="task-list__heading">
        <button
          type="button"
          tabIndex={-1}
          title="Show this day in Calendar"
          onClick={() => run("calendar.goto", undefined, day)}
        >
          {title}
        </button>
        <span className="task-list__total">{total}</span>
      </h2>
    );
  }

  const title = group.listId === null ? "No list" : group.title;
  if (!title) return null;

  return (
    <h2 className="task-list__heading" data-key={group.key}>
      {title}
      <span className="task-list__total">{total}</span>
    </h2>
  );
}
