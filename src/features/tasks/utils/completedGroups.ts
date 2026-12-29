import { getDateKey } from "../../../shared/calendarDate";
import type { Task } from "../task.types";
import type { TaskGroup, TaskRow, TaskViewOptions } from "./taskGroups";
import type { TaskIndex } from "./taskIndex";

export function createCompletedGroups(
  { data, children }: TaskIndex,
  { completed, filter, expanded }: Pick<TaskViewOptions, "completed" | "filter" | "expanded">,
): TaskGroup[] {
  if (completed === "none") return [];

  const oldest = completed === "all" || filter ? "" : completed.completedAt;
  const finished = [...data.tasks.values()]
    .filter((task): task is Task & { completedAt: string } => task.completedAt !== null)
    .filter((task) => task.completedAt >= oldest && (!filter || filter(task)))
    .filter((task) => !task.parentId || !data.tasks.get(task.parentId)?.completedAt)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || b.id.localeCompare(a.id));
  const groups: (TaskGroup & { rows: TaskRow[] })[] = [];

  for (const task of finished) {
    const day = getDateKey(new Date(task.completedAt));
    let group = groups[groups.length - 1] as (typeof groups)[number] | undefined;
    if (group?.day !== day) {
      group = { key: day, day, rows: [] };
      groups.push(group);
    }

    const nested = children.get(task.id) ?? [];
    const open = nested.length > 0 && expanded.has(task.id);
    const row = { depth: 0 as const, block: null, subtasks: null, expanded: false };
    group.rows.push(
      {
        ...row,
        task,
        subtasks: nested.length ? { done: nested.length, total: nested.length } : null,
        expanded: open,
      },
      ...(open ? nested : []).map((child) => ({ ...row, task: child, depth: 1 as const })),
    );
  }

  return groups;
}
