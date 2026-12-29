import { useMemo } from "react";

import type { TaskSnapshot } from "../store/taskStore.types";
import { createCompletedGroups } from "../utils/completedGroups";
import { createTaskFilter } from "../utils/taskFilter";
import { createTaskGroups } from "../utils/taskGroups";
import type { TaskIndex } from "../utils/taskIndex";
import type { TaskViewController } from "./useTaskView";

export function useTaskRows(
  index: TaskIndex,
  { view, sort, grouping, filter: active, expanded, kept }: TaskViewController,
  completed: TaskSnapshot["completed"],
) {
  return useMemo(() => {
    const filter = createTaskFilter(active?.text ?? "", active?.tokens, index.today);
    const options = { view, sort, grouping, filter, expanded, kept, completed };
    const groups =
      view === "completed"
        ? createCompletedGroups(index, options)
        : createTaskGroups(index, options);

    return { groups, ids: groups.flatMap(({ rows }) => rows.map(({ task }) => task.id)) };
  }, [index, view, sort, grouping, active, expanded, kept, completed]);
}
