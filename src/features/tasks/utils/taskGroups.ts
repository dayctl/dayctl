import { getDateKey } from "../../../shared/calendarDate";
import type { CompletedCursor, Task, TaskPriority, TaskTimeBlock } from "../task.types";
import type { TaskIndex } from "./taskIndex";
import { getUpcomingDay, getViewListId, taskMatchesView } from "./taskViews";
import type { TaskViewId } from "./taskViews";
import { TASK_COMPARATORS } from "./taskSort";
import type { TaskGrouping, TaskSort } from "./taskSort";
import { TASK_PRIORITY_LABELS } from "./taskFilter";

export interface TaskRow {
  task: Task;
  depth: 0 | 1;
  block: TaskTimeBlock | null;
  subtasks: { done: number; total: number } | null;
  expanded: boolean;
}

export interface TaskGroup {
  key: string;
  day?: string;
  listId?: string | null;
  title?: string;
  rows: readonly TaskRow[];
}

export interface KeptTask {
  task: Task;
  blocks: readonly TaskTimeBlock[] | undefined;
}

export interface TaskViewOptions {
  view: TaskViewId;
  sort: TaskSort;
  grouping?: TaskGrouping;
  filter: ((task: Task) => boolean) | null;
  expanded: ReadonlySet<string>;
  kept: ReadonlyMap<string, KeptTask>;
  completed: CompletedCursor | "none" | "all";
}

const PRIORITIES: readonly TaskPriority[] = [3, 2, 1, 0];

interface Entry extends KeptTask {
  current: Task;
}

function getTodayBlock(index: TaskIndex, blocks: readonly TaskTimeBlock[] = []) {
  return (
    blocks.find((block) => {
      const day = getDateKey(new Date(block.startsAt));
      const end = getDateKey(new Date(Date.parse(block.endsAt) - 1));

      return day <= index.today && end >= index.today;
    }) ?? null
  );
}

function getNextBlock(index: TaskIndex, blocks: readonly TaskTimeBlock[] = []) {
  return blocks.find((block) => getDateKey(new Date(block.startsAt)) >= index.today) ?? null;
}

function listEntries(index: TaskIndex, options: TaskViewOptions): Entry[] {
  const entries: Entry[] = [];

  for (const current of index.top) {
    const kept = current.completedAt ? options.kept.get(current.id) : undefined;
    if (current.completedAt && !kept) continue;

    const task = kept?.task ?? current;
    const blocks = kept?.blocks ?? index.blocks.get(current.id);
    const matches =
      taskMatchesView(options.view, task, blocks, index.today) &&
      (!options.filter ||
        options.filter(current) ||
        index.children.get(current.id)?.some(options.filter));
    if (matches) entries.push({ task, blocks, current });
  }

  return entries;
}

function createRows(index: TaskIndex, options: TaskViewOptions, entry: Entry): TaskRow[] {
  const children = index.children.get(entry.current.id) ?? [];
  const expanded = children.length > 0 && options.expanded.has(entry.current.id);
  const row: TaskRow = {
    task: entry.current,
    depth: 0,
    block:
      options.view === "today"
        ? getTodayBlock(index, entry.blocks)
        : getNextBlock(index, entry.blocks),
    subtasks:
      children.length > 0
        ? { done: children.filter((task) => task.completedAt).length, total: children.length }
        : null,
    expanded,
  };
  if (!expanded) return [row];

  return [
    row,
    ...children.map((task) => ({
      task,
      depth: 1 as const,
      block: null,
      subtasks: null,
      expanded: false,
    })),
  ];
}

function groupBy(entries: readonly Entry[], key: (entry: Entry) => string) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const id = key(entry);
    const items = groups.get(id);
    if (items) items.push(entry);
    else groups.set(id, [entry]);
  }
  return groups;
}

function arrange(index: TaskIndex, options: TaskViewOptions, entries: Entry[]) {
  const { view, grouping = "schedule" } = options;

  if (view === "upcoming") {
    const days = groupBy(entries, ({ task, blocks }) => getUpcomingDay(task, blocks, index.today));
    return [...days]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([day, items]) => ({ key: day, day, items }));
  }
  if (grouping === "none") return [{ key: "all", items: entries }];
  if (grouping === "priority") {
    return PRIORITIES.map((priority) => ({
      key: `priority-${priority}`,
      title: priority ? `${TASK_PRIORITY_LABELS[priority]} priority` : "No priority",
      items: entries.filter(({ task }) => task.priority === priority),
    }));
  }
  if (view === "anytime" || (grouping === "list" && !getViewListId(view))) {
    const lists = groupBy(entries, ({ task }) => task.listId ?? "");
    const order = ["", ...[...index.data.lists.values()].sort(byPosition).map(({ id }) => id)];
    return order.flatMap((id) => {
      const items = lists.get(id);
      return items ? [{ key: id || "none", listId: id || null, items }] : [];
    });
  }
  if (view === "today") {
    const start = (entry: Entry) => getTodayBlock(index, entry.blocks)?.startsAt;
    const rest = entries.filter((entry) => !start(entry));
    const late = ({ task }: Entry) => task.dueDate !== null && task.dueDate < index.today;
    return [
      { key: "overdue", title: "Overdue", items: rest.filter(late) },
      {
        key: "scheduled",
        title: "Scheduled",
        items: entries.filter(start).sort((a, b) => (start(a)! < start(b)! ? -1 : 1)),
      },
      { key: "unscheduled", title: "Unscheduled", items: rest.filter((entry) => !late(entry)) },
    ];
  }
  if (getViewListId(view)) {
    return [
      { key: "open", items: entries.filter(({ task }) => !task.someday) },
      { key: "someday", title: "Someday", items: entries.filter(({ task }) => task.someday) },
    ];
  }

  return [{ key: "all", items: entries }];
}

export function byPosition(first: { position: number }, second: { position: number }): number {
  return first.position - second.position;
}

export function createTaskGroups(index: TaskIndex, options: TaskViewOptions): TaskGroup[] {
  const entries = listEntries(index, options);
  const sort = options.view === "today" && options.sort === "manual" ? "priority" : options.sort;
  const compare = TASK_COMPARATORS[sort];
  if (compare) entries.sort((a, b) => compare(a.task, b.task));

  return arrange(index, options, entries)
    .filter(({ items }) => items.length > 0)
    .map(({ items, ...group }) => ({
      ...group,
      rows: items.flatMap((entry) => createRows(index, options, entry)),
    }));
}
