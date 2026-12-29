import type { Task } from "../task.types";

export const TASK_SORTS = ["manual", "due", "scheduled", "priority", "title", "created"] as const;

export const TASK_GROUPINGS = ["schedule", "list", "priority", "none"] as const;

export type TaskGrouping = (typeof TASK_GROUPINGS)[number];
export type TaskSort = (typeof TASK_SORTS)[number];

export const TASK_GROUPING_LABELS: Record<TaskGrouping, string> = {
  schedule: "Schedule",
  list: "List",
  priority: "Priority",
  none: "None",
};

export function getGroupingLabel(grouping: TaskGrouping, view: string): string {
  return grouping === "schedule" && view !== "today" ? "Automatic" : TASK_GROUPING_LABELS[grouping];
}

export const TASK_SORT_LABELS: Record<TaskSort, string> = {
  manual: "Manual",
  due: "Due date",
  scheduled: "Scheduled date",
  priority: "Priority",
  title: "Title",
  created: "Date created",
};

export function getSortLabel(sort: TaskSort, view: string): string {
  return sort === "manual" && view === "today" ? "Automatic" : TASK_SORT_LABELS[sort];
}

function byDate(key: "dueDate" | "scheduledDate") {
  return (first: Task, second: Task) => (first[key] ?? "9999").localeCompare(second[key] ?? "9999");
}

export const TASK_COMPARATORS: Record<TaskSort, ((a: Task, b: Task) => number) | null> = {
  manual: null,
  due: byDate("dueDate"),
  scheduled: byDate("scheduledDate"),
  priority: (a, b) => b.priority - a.priority,
  title: (a, b) => a.title.localeCompare(b.title),
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
};
