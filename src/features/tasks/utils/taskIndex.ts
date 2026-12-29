import { addDays, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { Task, TaskData, TaskTimeBlock } from "../task.types";

export interface TaskIndex {
  data: TaskData;
  today: string;
  top: readonly Task[];
  children: ReadonlyMap<string, readonly Task[]>;
  blocks: ReadonlyMap<string, readonly TaskTimeBlock[]>;
}

export function compareTaskPosition(first: Task, second: Task): number {
  return first.position - second.position || first.createdAt.localeCompare(second.createdAt);
}

function group<T>(records: Iterable<T>, key: (record: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const record of records) {
    const id = key(record);
    const existing = groups.get(id);
    if (existing) existing.push(record);
    else groups.set(id, [record]);
  }

  return groups;
}

export function createTaskIndex(data: TaskData, today: string): TaskIndex {
  const top: Task[] = [];
  const nested: Task[] = [];
  for (const task of data.tasks.values()) (task.parentId ? nested : top).push(task);

  const blocks = [...data.blocks.values()].sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1));

  return {
    data,
    today,
    top: top.sort(compareTaskPosition),
    children: group(nested.sort(compareTaskPosition), (task) => task.parentId ?? ""),
    blocks: group(blocks, (block) => block.taskId),
  };
}

export function getPlanDay(
  task: Task,
  blocks: readonly TaskTimeBlock[] = [],
  today: string,
): string | null {
  if (task.someday) return null;
  if (blocks.length === 0) return task.scheduledDate;

  const days = blocks.map((block) => getDateKey(new Date(block.startsAt)));
  if (task.scheduledDate) days.push(task.scheduledDate);
  days.sort();

  return days.find((day) => day >= today) ?? days[days.length - 1] ?? null;
}

export function isOverdue(task: Task, today: string): boolean {
  return !task.completedAt && task.dueDate !== null && task.dueDate < today;
}

export function getScheduledToday({ data, today }: TaskIndex): number {
  const start = calendarDateToLocalDate(today);
  const end = addDays(start, 1).getTime();
  const open = [...data.blocks.values()]
    .filter(({ taskId }) => !data.tasks.get(taskId)?.completedAt)
    .map(({ startsAt, endsAt }) => ({
      from: Math.max(Date.parse(startsAt), start.getTime()),
      to: Math.min(Date.parse(endsAt), end),
    }))
    .filter(({ from, to }) => to > from)
    .sort((first, second) => first.from - second.from);
  let counted = start.getTime();
  let total = 0;

  for (const { from, to } of open) {
    total += Math.max(to - Math.max(from, counted), 0);
    counted = Math.max(counted, to);
  }

  return Math.round(total / 60_000);
}
