import type { Task } from "../task.types";
import type { TaskIndex } from "./taskIndex";
import { taskMatchesView } from "./taskViews";
import type { TaskViewId } from "./taskViews";

export function getUnplannedTasks(
  index: TaskIndex,
  view: TaskViewId | null = null,
  now = Date.now(),
): Task[] {
  return index.top.filter((task) => {
    const blocks = index.blocks.get(task.id);

    return (
      !task.completedAt &&
      (view ? taskMatchesView(view, task, blocks, index.today) : !task.someday) &&
      !blocks?.some((block) => Date.parse(block.endsAt) > now)
    );
  });
}
