import { useMemo } from "react";

import { getTaskCalendarId } from "../utils/taskCalendarItems";
import type { TasksController } from "./useTasksController";

export function useTaskListColors({ index }: TasksController): ReadonlyMap<string, string> {
  const { lists } = index.data;

  return useMemo(
    () => new Map([...lists.values()].map(({ id, color }) => [getTaskCalendarId(id), color])),
    [lists],
  );
}
