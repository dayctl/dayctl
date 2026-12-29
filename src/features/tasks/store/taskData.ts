import type { TaskChange, TaskData, TaskPage } from "../task.types";

export const EMPTY_TASK_DATA: TaskData = { lists: new Map(), tasks: new Map(), blocks: new Map() };

export function createTaskData(page: TaskPage): TaskData {
  return applyTaskChange(EMPTY_TASK_DATA, page);
}

function without<T>(
  records: ReadonlyMap<string, T>,
  removed: ReadonlySet<string>,
  owner?: (record: T) => string | null,
): ReadonlyMap<string, T> {
  if (removed.size === 0) return records;

  return new Map(
    [...records].filter(
      ([id, record]) => !removed.has(id) && !(owner && removed.has(owner(record) ?? "")),
    ),
  );
}

function upsert<T extends { id: string }>(
  records: ReadonlyMap<string, T>,
  changed: readonly T[] = [],
): ReadonlyMap<string, T> {
  if (changed.length === 0) return records;

  const next = new Map(records);
  for (const record of changed) next.set(record.id, record);
  return next;
}

export function applyTaskChange(data: TaskData, change: TaskChange): TaskData {
  const removedLists = new Set(change.removedLists);
  let tasks = without(
    upsert(data.tasks, change.tasks),
    new Set(change.removedTasks),
    (task) => task.parentId,
  );

  if (removedLists.size > 0) {
    tasks = new Map(
      [...tasks].map(([id, task]) => [
        id,
        task.listId && removedLists.has(task.listId) ? { ...task, listId: null } : task,
      ]),
    );
  }

  let blocks = upsert(without(data.blocks, new Set(change.removedBlocks)), change.blocks);
  if (change.removedTasks?.length) {
    blocks = new Map([...blocks].filter(([, block]) => tasks.has(block.taskId)));
  }

  return { lists: without(upsert(data.lists, change.lists), removedLists), tasks, blocks };
}

function difference<T>(from: ReadonlyMap<string, T>, to: ReadonlyMap<string, T>) {
  if (from === to) return { changed: [], removed: [] };

  return {
    changed: [...to].filter(([id, record]) => from.get(id) !== record).map(([, record]) => record),
    removed: [...from.keys()].filter((id) => !to.has(id)),
  };
}

export function diffTaskData(from: TaskData, to: TaskData): TaskChange {
  const lists = difference(from.lists, to.lists);
  const tasks = difference(from.tasks, to.tasks);
  const blocks = difference(from.blocks, to.blocks);

  return {
    lists: lists.changed,
    tasks: tasks.changed,
    blocks: blocks.changed,
    removedLists: lists.removed,
    removedTasks: tasks.removed,
    removedBlocks: blocks.removed,
  };
}

export function isEmptyTaskChange(change: TaskChange): boolean {
  return Object.values(change).every((records: readonly unknown[]) => records.length === 0);
}
