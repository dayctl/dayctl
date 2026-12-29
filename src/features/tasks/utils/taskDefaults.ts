import { addDays, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { Task } from "../task.types";
import type { TaskPlace } from "./taskActions";
import type { TaskDraft } from "./taskChanges";
import type { TaskIndex } from "./taskIndex";
import { getViewListId, getViewTag } from "./taskViews";
import type { TaskViewId } from "./taskViews";

export function getViewDefaults(
  view: TaskViewId,
  index: TaskIndex,
  near: string | null,
  fallback: string | null = null,
): Omit<TaskDraft, "title"> {
  const listId = getViewListId(view);
  if (listId) return { listId };

  const tag = getViewTag(view);
  if (tag) return { tags: [tag], listId: fallback };

  switch (view) {
    case "today":
      return { scheduledDate: index.today, listId: fallback };
    case "upcoming":
      return {
        scheduledDate: getDateKey(addDays(calendarDateToLocalDate(index.today), 1)),
        listId: fallback,
      };
    case "anytime":
      return { listId: index.data.tasks.get(near ?? "")?.listId ?? fallback };
    case "someday":
      return { someday: true, listId: fallback };
    default:
      return {};
  }
}

export function getNextPlace(task: Task, today: string, duration: number): TaskPlace {
  const now = new Date();
  const date = task.scheduledDate && task.scheduledDate > today ? task.scheduledDate : today;
  const next = (Math.floor((now.getHours() * 60 + now.getMinutes()) / 30) + 1) * 30;
  const minute = date === today ? Math.min(next, 23 * 60 + 30) : 9 * 60;

  return { date, minute, duration: task.estimateMinutes ?? duration };
}
