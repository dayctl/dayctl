import { useState } from "react";

import type { TaskPreferences } from "../../../app/preferences/taskPreferences";
import type { KeptTask } from "../utils/taskGroups";
import type { TaskGrouping, TaskSort } from "../utils/taskSort";
import type { TaskTokenValue } from "../utils/taskTokens";
import {
  loadTaskGroupings,
  loadTaskSorts,
  loadTaskView,
  saveTaskGroupings,
  saveTaskSorts,
  saveTaskView,
} from "../utils/taskViewState";
import type { TaskViewId } from "../utils/taskViews";

const NOTHING_KEPT: ReadonlyMap<string, KeptTask> = new Map();

type Defaults = Pick<TaskPreferences, "taskView" | "taskSort" | "taskGrouping">;

export function useTaskView(defaults: Defaults) {
  const [view, setView] = useState(() => loadTaskView(defaults.taskView));
  const [sorts, setSorts] = useState(loadTaskSorts);
  const [groupings, setGroupings] = useState(loadTaskGroupings);
  const [filters, setFilters] = useState<Readonly<Record<string, TaskTokenValue | null>>>({});
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [kept, setKept] = useState(NOTHING_KEPT);

  return {
    view,
    sort: sorts[view] ?? defaults.taskSort,
    grouping: groupings[view] ?? defaults.taskGrouping,
    filter: filters[view] ?? null,
    expanded,
    kept,
    setFilter: (filter: TaskTokenValue | null) =>
      setFilters((current) => ({ ...current, [view]: filter })),
    show: (next: TaskViewId) => {
      setView(next);
      setKept(NOTHING_KEPT);
      saveTaskView(next);
    },
    setSort: (sort: TaskSort) => {
      const next = { ...sorts, [view]: sort };
      setSorts(next);
      setKept(NOTHING_KEPT);
      saveTaskSorts(next);
    },
    setGrouping: (grouping: TaskGrouping) => {
      const next = { ...groupings, [view]: grouping };
      setGroupings(next);
      saveTaskGroupings(next);
    },
    setExpandedTask: (id: string, open: boolean) => {
      setExpanded((current) => {
        if (current.has(id) === open) return current;
        const next = new Set(current);
        if (open) next.add(id);
        else next.delete(id);
        return next;
      });
    },
    keep: (tasks: readonly KeptTask[]) => {
      setKept(
        (current) =>
          new Map([
            ...current,
            ...tasks
              .filter(({ task }) => !task.completedAt)
              .map((entry) => [entry.task.id, entry] as const),
          ]),
      );
    },
  };
}

export type TaskViewController = ReturnType<typeof useTaskView>;
