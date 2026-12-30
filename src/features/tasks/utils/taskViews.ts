import type { Task, TaskTimeBlock } from "../task.types";
import { getPlanDay } from "./taskIndex";
import type { TaskIndex } from "./taskIndex";

export const TASK_VIEWS = [
  "inbox",
  "today",
  "upcoming",
  "anytime",
  "someday",
  "completed",
] as const;

export type BuiltInTaskView = (typeof TASK_VIEWS)[number];
export type TaskViewId = BuiltInTaskView | `list:${string}` | `tag:${string}`;

export const TASK_VIEW_LABELS: Record<BuiltInTaskView, string> = {
  inbox: "Inbox",
  today: "Today",
  upcoming: "Upcoming",
  anytime: "Anytime",
  someday: "Someday",
  completed: "Completed",
};

export function isBuiltInTaskView(view: string): view is BuiltInTaskView {
  return (TASK_VIEWS as readonly string[]).includes(view);
}

export function getViewListId(view: TaskViewId): string | null {
  return view.startsWith("list:") ? view.slice(5) : null;
}

export function getViewTag(view: TaskViewId): string | null {
  return view.startsWith("tag:") ? view.slice(4) : null;
}

export function getTaskViewLabel(index: TaskIndex, view: TaskViewId): string {
  if (isBuiltInTaskView(view)) return TASK_VIEW_LABELS[view];

  return index.data.lists.get(getViewListId(view) ?? "")?.name ?? getViewTag(view) ?? "";
}

export function isSameTag(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

export function hasTag(task: Task, tag: string): boolean {
  return task.tags.some((other) => isSameTag(other, tag));
}

export function getUpcomingDay(
  task: Task,
  blocks: readonly TaskTimeBlock[] | undefined,
  today: string,
): string {
  const days = [getPlanDay(task, blocks, today), task.dueDate].filter((day) => day !== null);

  return days.sort()[0];
}

export function taskMatchesView(
  view: TaskViewId,
  task: Task,
  blocks: readonly TaskTimeBlock[] | undefined,
  today: string,
): boolean {
  const listId = getViewListId(view);
  if (listId) return task.listId === listId;

  const tag = getViewTag(view);
  if (tag) return hasTag(task, tag);

  return matchesPlan(view, task, getPlanDay(task, blocks, today), today);
}

function matchesPlan(view: TaskViewId, task: Task, plan: string | null, today: string): boolean {
  const isToday =
    (plan !== null && plan <= today) || (task.dueDate !== null && task.dueDate <= today);
  const isInbox = !task.listId && !plan && !task.someday;

  switch (view) {
    case "inbox":
      return isInbox;
    case "today":
      return isToday;
    case "upcoming":
      return !isToday && (plan !== null || task.dueDate !== null);
    case "anytime":
      return !isInbox && !task.someday && !(plan !== null && plan > today);
    case "someday":
      return task.someday;
    default:
      return false;
  }
}

interface TaskCounts {
  inbox: number;
  today: number;
  lists: ReadonlyMap<string, number>;
  tags: readonly { tag: string; count: number }[];
}

export function countTasks(index: TaskIndex): TaskCounts {
  const lists = new Map<string, number>();
  const tags = new Map<string, { tag: string; count: number }>();
  let inbox = 0;
  let today = 0;

  for (const task of index.top) {
    if (task.completedAt) continue;

    const plan = getPlanDay(task, index.blocks.get(task.id), index.today);
    if (matchesPlan("inbox", task, plan, index.today)) inbox += 1;
    if (matchesPlan("today", task, plan, index.today)) today += 1;
    if (task.listId) lists.set(task.listId, (lists.get(task.listId) ?? 0) + 1);
    for (const tag of task.tags) {
      const key = tag.toLowerCase();
      tags.set(key, { tag: tags.get(key)?.tag ?? tag, count: (tags.get(key)?.count ?? 0) + 1 });
    }
  }

  return {
    inbox,
    today,
    lists,
    tags: [...tags.values()].sort((a, b) => a.tag.localeCompare(b.tag)),
  };
}
