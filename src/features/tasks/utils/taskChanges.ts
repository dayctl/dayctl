import type { Task, TaskChange, TaskTimeBlock } from "../task.types";
import type { TaskIndex } from "./taskIndex";
import { compareTaskPosition } from "./taskIndex";
import { placeRecords } from "./taskPosition";

export type TaskDraft = Partial<
  Pick<
    Task,
    | "listId"
    | "parentId"
    | "notes"
    | "priority"
    | "dueDate"
    | "scheduledDate"
    | "someday"
    | "estimateMinutes"
    | "tags"
  >
> & { title: string };

export function getSiblings(index: TaskIndex, task: Pick<Task, "parentId" | "listId">) {
  return task.parentId
    ? (index.children.get(task.parentId) ?? [])
    : index.top.filter((other) => !other.completedAt && other.listId === task.listId);
}

export function createTask(
  index: TaskIndex,
  draft: TaskDraft,
  now: Date,
  after?: string | null,
): Task[] {
  const at = now.toISOString();
  const task: Task = {
    id: crypto.randomUUID(),
    listId: null,
    parentId: null,
    notes: "",
    priority: 0,
    dueDate: null,
    scheduledDate: null,
    someday: false,
    estimateMinutes: null,
    tags: [],
    position: 0,
    completedAt: null,
    completedWithParent: false,
    createdAt: at,
    updatedAt: at,
    ...draft,
  };
  const siblings = getSiblings(index, task);
  const previous = siblings.findIndex((sibling) => sibling.id === after);

  return placeRecords(siblings, [task], previous < 0 ? siblings.length : previous + 1);
}

function selected(index: TaskIndex, ids: Iterable<string>): Task[] {
  return [...ids].flatMap((id) => index.data.tasks.get(id) ?? []);
}

function getFutureBlocks(index: TaskIndex, ids: Iterable<string>, now: Date) {
  const time = now.toISOString();

  return [...ids].flatMap((id) =>
    (index.blocks.get(id) ?? []).filter((block) => block.startsAt > time),
  );
}

export function editTasks(
  index: TaskIndex,
  ids: Iterable<string>,
  patch: Partial<Task> | ((task: Task) => Partial<Task>),
  now: Date,
): Task[] {
  return selected(index, ids).flatMap((task) => {
    const next = typeof patch === "function" ? patch(task) : patch;
    const changed = Object.entries(next).some(([key, value]) => task[key as keyof Task] !== value);

    return changed ? [{ ...task, ...next, updatedAt: now.toISOString() }] : [];
  });
}

export function completeTasks(index: TaskIndex, ids: Iterable<string>, now: Date): TaskChange {
  const at = now.toISOString();
  const tasks = new Map<string, Task>();
  const open = selected(index, ids).filter((task) => !task.completedAt);

  for (const task of open) {
    tasks.set(task.id, {
      ...task,
      completedAt: at,
      completedWithParent: false,
      updatedAt: at,
    });
  }
  for (const task of open) {
    for (const child of index.children.get(task.id) ?? []) {
      if (child.completedAt || tasks.has(child.id)) continue;
      tasks.set(child.id, { ...child, completedAt: at, completedWithParent: true, updatedAt: at });
    }
  }

  return {
    tasks: [...tasks.values()],
    removedBlocks: getFutureBlocks(
      index,
      open.map((task) => task.id),
      now,
    ).map((block) => block.id),
  };
}

export function reopenTasks(index: TaskIndex, ids: Iterable<string>, now: Date): TaskChange {
  const tasks = new Map<string, Task>();
  const reopen = (task: Task, completedAt: string | null = null) =>
    tasks.set(task.id, {
      ...task,
      completedAt,
      completedWithParent: false,
      updatedAt: now.toISOString(),
    });
  const closed = selected(index, ids).filter((task) => task.completedAt);

  for (const task of closed.filter((entry) => !entry.parentId)) {
    reopen(task);
    for (const child of index.children.get(task.id) ?? []) {
      if (child.completedWithParent) reopen(child);
    }
  }
  for (const task of closed.filter((entry) => entry.parentId)) {
    const parent = index.data.tasks.get(task.parentId ?? "");
    if (parent?.completedAt && !tasks.has(parent.id)) {
      reopen(parent);
      for (const child of index.children.get(parent.id) ?? []) {
        if (child.completedWithParent) reopen(child, child.completedAt);
      }
    }
    reopen(task);
  }

  return { tasks: [...tasks.values()] };
}

export function setSomeday(index: TaskIndex, ids: Iterable<string>, now: Date): TaskChange {
  const all = [...ids];

  return {
    tasks: editTasks(index, all, { someday: true, scheduledDate: null }, now),
    removedBlocks: getFutureBlocks(index, all, now).map((block) => block.id),
  };
}

export function duplicateTasks(index: TaskIndex, ids: Iterable<string>, now: Date): Task[] {
  const wanted = new Set(ids);
  const originals = selected(index, wanted).filter((task) => !wanted.has(task.parentId ?? ""));
  const at = now.toISOString();
  const copy = (task: Task, parentId = task.parentId): Task => ({
    ...task,
    id: crypto.randomUUID(),
    parentId,
    completedAt: null,
    completedWithParent: false,
    createdAt: at,
    updatedAt: at,
  });

  return originals.sort(compareTaskPosition).flatMap((original) => {
    const duplicate = copy(original);
    const siblings = getSiblings(index, original);
    const at = siblings.findIndex((task) => task.id === original.id);
    const placed = placeRecords(siblings, [duplicate], at < 0 ? siblings.length : at + 1);

    return [
      ...placed,
      ...(index.children.get(original.id) ?? []).map((child) => copy(child, duplicate.id)),
    ];
  });
}

export function createTimeBlock(taskId: string, start: Date, minutes: number): TaskTimeBlock {
  return {
    id: crypto.randomUUID(),
    taskId,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
  };
}
