import { formatDuration } from "../../../shared/formatters";
import type { TaskGroup } from "./taskGroups";
import { getScheduledToday, isOverdue } from "./taskIndex";
import type { TaskIndex } from "./taskIndex";
import type { TaskViewId } from "./taskViews";

interface TaskSummary {
  done: number;
  total: number;
  overdue: number;
  scheduled: string | null;
}

export function getTaskSummary(
  view: TaskViewId,
  groups: readonly TaskGroup[],
  index: TaskIndex,
): TaskSummary {
  const rows = groups.flatMap((group) => group.rows).filter(({ depth }) => depth === 0);
  const minutes = view === "today" ? getScheduledToday(index) : 0;

  return {
    done: view === "completed" ? 0 : rows.filter(({ task }) => task.completedAt).length,
    total: rows.length,
    overdue: rows.filter(({ task }) => isOverdue(task, index.today)).length,
    scheduled: minutes > 0 ? formatDuration(minutes) : null,
  };
}

export function describeTaskCount({ done, total }: TaskSummary): string {
  if (done > 0) return `${done} of ${total} done`;

  return total === 1 ? "1 task" : `${total} tasks`;
}
