import type { TaskData } from "../task.types";
import { createTaskIndex } from "./taskIndex";
import type { TaskIndex } from "./taskIndex";

export function createTaskIndexReader() {
  let last: { index: TaskIndex; timeZone: string } | null = null;

  return (data: TaskData, today: string, timeZone: string): TaskIndex => {
    if (last?.index.data !== data || last.index.today !== today || last.timeZone !== timeZone) {
      last = { index: createTaskIndex(data, today), timeZone };
    }

    return last.index;
  };
}
