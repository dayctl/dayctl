import { readStoredValue, writeStoredValue } from "../../../shared/storedValue";
import type { DefaultTaskView } from "../../../app/preferences/taskPreferences";
import type { TaskIndex } from "./taskIndex";
import { TASK_GROUPINGS, TASK_SORTS } from "./taskSort";
import type { TaskGrouping, TaskSort } from "./taskSort";
import { getViewListId, getViewTag, isBuiltInTaskView } from "./taskViews";
import type { TaskViewId } from "./taskViews";

const VIEW_STORAGE_KEY = "dayctl.tasks.view.v1";
const SORT_STORAGE_KEY = "dayctl.tasks.sort.v1";
const GROUPING_STORAGE_KEY = "dayctl.tasks.grouping.v1";

type TaskSorts = Readonly<Record<string, TaskSort>>;
type TaskGroupings = Readonly<Record<string, TaskGrouping>>;

export function isTaskViewId(value: unknown): value is TaskViewId {
  return (
    typeof value === "string" &&
    (isBuiltInTaskView(value) || /^(?:list|tag):./.test(value)) &&
    value.length <= 128
  );
}

export function loadTaskView(preference: DefaultTaskView): TaskViewId {
  if (preference !== "last") return preference;

  const stored = readStoredValue(VIEW_STORAGE_KEY);
  return isTaskViewId(stored) ? stored : "today";
}

export function saveTaskView(view: TaskViewId): void {
  writeStoredValue(VIEW_STORAGE_KEY, view);
}

function loadChoices<T extends string>(
  key: string,
  choices: readonly T[],
): Readonly<Record<string, T>> {
  const stored = readStoredValue(key);
  if (typeof stored !== "object" || stored === null) return {};

  return Object.fromEntries(
    Object.entries(stored).flatMap(([view, choice]) => {
      const known = choices.find((entry) => entry === choice);
      return known && isTaskViewId(view) ? [[view, known]] : [];
    }),
  );
}

export function loadTaskSorts(): TaskSorts {
  return loadChoices(SORT_STORAGE_KEY, TASK_SORTS);
}

export function saveTaskSorts(sorts: TaskSorts): void {
  writeStoredValue(SORT_STORAGE_KEY, sorts);
}

export function loadTaskGroupings(): TaskGroupings {
  return loadChoices(GROUPING_STORAGE_KEY, TASK_GROUPINGS);
}

export function saveTaskGroupings(groupings: TaskGroupings): void {
  writeStoredValue(GROUPING_STORAGE_KEY, groupings);
}

export function getKnownView(index: TaskIndex, view: TaskViewId): TaskViewId {
  const listId = getViewListId(view);

  return listId && !index.data.lists.has(listId) ? "inbox" : view;
}

export function canSortView(view: TaskViewId): boolean {
  return view !== "upcoming" && view !== "completed";
}

export function hasManualOrder(view: TaskViewId, sort: TaskSort, grouping: TaskGrouping): boolean {
  return (
    sort === "manual" &&
    grouping !== "priority" &&
    canSortView(view) &&
    view !== "today" &&
    !getViewTag(view)
  );
}
