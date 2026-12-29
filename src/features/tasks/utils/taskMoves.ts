import type { Task } from "../task.types";
import { editTasks, getSiblings } from "./taskChanges";
import type { TaskIndex } from "./taskIndex";
import { placeRecords } from "./taskPosition";

export function placeTasks(
  index: TaskIndex,
  ids: readonly string[],
  target: string,
  side: "before" | "after",
): Task[] {
  const anchor = index.data.tasks.get(target);
  if (!anchor) return [];

  const moving = new Set(ids);
  const siblings = getSiblings(index, anchor);
  const moved = siblings.filter((task) => moving.has(task.id));
  const rest = siblings.filter((task) => !moving.has(task.id));
  const at = rest.findIndex((task) => task.id === target);
  if (at < 0 || moved.length === 0) return [];

  return placeRecords(rest, moved, side === "before" ? at : at + 1);
}

export function shiftTasks(
  index: TaskIndex,
  ids: readonly string[],
  visible: readonly string[],
  direction: -1 | 1,
): Task[] {
  const first = index.data.tasks.get(ids[0]);
  if (!first) return [];

  const shown = new Set(visible);
  const moving = new Set(ids);
  const siblings = getSiblings(index, first).filter((task) => shown.has(task.id));
  const edges = siblings.flatMap((task, at) => (moving.has(task.id) ? [at] : []));
  const edge = direction < 0 ? edges[0] : edges[edges.length - 1];
  const target = edges.length === 0 ? undefined : siblings[edge + direction];

  return target ? placeTasks(index, ids, target.id, direction < 0 ? "before" : "after") : [];
}

export function moveTasksToList(
  index: TaskIndex,
  ids: Iterable<string>,
  listId: string | null,
  now: Date,
): Task[] {
  const moving = editTasks(index, ids, { listId }, now);
  const siblings = getSiblings(index, { parentId: null, listId });

  return placeRecords(siblings, moving, siblings.length);
}

export function convertToTask(index: TaskIndex, id: string, now: Date): Task[] {
  const listId = index.data.tasks.get(index.data.tasks.get(id)?.parentId ?? "")?.listId ?? null;
  const siblings = getSiblings(index, { parentId: null, listId });
  const moving = editTasks(
    index,
    [id],
    { parentId: null, listId, completedWithParent: false },
    now,
  );

  return placeRecords(siblings, moving, siblings.length);
}
