import type { TaskStore } from "../store/taskStore";
import type { TaskList } from "../task.types";
import { byPosition } from "./taskGroups";
import { placeRecords } from "./taskPosition";
import { validateTaskList } from "./taskValidation";

const LIST_COLORS = [
  "#4c7bd9",
  "#2f9e6e",
  "#c9822b",
  "#b8557f",
  "#7a68c7",
  "#2a93a8",
  "#c2574b",
  "#75803a",
] as const;

export function getNextListColor(count: number): string {
  return LIST_COLORS[count % LIST_COLORS.length];
}

type TaskListFields = Partial<Pick<TaskList, "name" | "color" | "icon">>;

export function getTaskLists(lists: ReadonlyMap<string, TaskList>): TaskList[] {
  return [...lists.values()].sort(byPosition);
}

export function createTaskList(store: TaskStore, fields: TaskListFields): string | null {
  const lists = getTaskLists(store.getSnapshot().data.lists);
  const list: TaskList = {
    id: crypto.randomUUID(),
    color: getNextListColor(lists.length),
    icon: "list",
    position: 0,
    ...fields,
    name: fields.name?.trim() ?? "",
  };
  const problem = validateTaskList(list, lists);
  if (!problem) store.change({ lists: placeRecords(lists, [list], lists.length) }, "New list");

  return problem;
}

export function updateTaskList(
  store: TaskStore,
  list: TaskList,
  fields: TaskListFields,
): string | null {
  const next = { ...list, ...fields, name: (fields.name ?? list.name).trim() };
  const problem = validateTaskList(next, store.getSnapshot().data.lists.values());
  if (!problem) store.change({ lists: [next] }, "Edit list");

  return problem;
}

export function moveTaskList(store: TaskStore, id: string, position: number): void {
  const lists = getTaskLists(store.getSnapshot().data.lists);
  const moving = lists.filter((list) => list.id === id);
  const rest = lists.filter((list) => list.id !== id);
  if (moving.length === 0 || position < 0 || position > rest.length) return;

  store.change({ lists: placeRecords(rest, moving, position) }, "Reorder lists");
}
