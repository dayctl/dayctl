import type { PointerPosition } from "../../../shared/interactions/dragOverlay";
import { getSlotMinute } from "../../calendar/utils/timeGridGeometry";
import type { TaskActions } from "./taskActions";
import type { TaskIndex } from "./taskIndex";
import { getViewListId, getViewTag, hasTag } from "./taskViews";
import type { TaskViewId } from "./taskViews";
import { isTaskViewId } from "./taskViewState";

export type TaskDrop =
  | { kind: "place"; element: HTMLElement; id: string; side: "before" | "after" }
  | { kind: "view"; element: HTMLElement; view: TaskViewId }
  | { kind: "time"; element: HTMLElement; date: string; minute: number };

interface TaskDragContext {
  ids: readonly string[];
  index: TaskIndex;
  parentId: string | null;
  sortable: boolean;
}

function acceptsTasks(view: TaskViewId): boolean {
  return !["inbox", "upcoming", "anytime"].includes(view);
}

export function getTaskDrop(
  point: PointerPosition,
  { ids, index, parentId, sortable }: TaskDragContext,
): TaskDrop | null {
  const hit = document.elementFromPoint(point.x, point.y);
  const target = hit?.closest<HTMLElement>("[data-task-view]");
  const view = target?.dataset.taskView;

  if (target && !parentId && isTaskViewId(view) && acceptsTasks(view)) {
    return { kind: "view", element: target, view };
  }

  const day = hit?.closest<HTMLElement>(".task-planner .time-grid__day");
  if (day?.dataset.date && !parentId) {
    return {
      kind: "time",
      element: day,
      date: day.dataset.date,
      minute: getSlotMinute(day, point.y),
    };
  }

  const row = hit?.closest<HTMLElement>("[data-task-id]");
  const id = row?.dataset.taskId;
  if (!row || !id || !sortable || ids.includes(id)) return null;

  const moving = index.data.tasks.get(ids[0]);
  const anchor = index.data.tasks.get(id);
  if (anchor?.parentId !== parentId || anchor?.listId !== moving?.listId) return null;

  const { top, height } = row.getBoundingClientRect();

  return {
    kind: "place",
    element: row,
    id,
    side: point.y < top + height / 2 ? "before" : "after",
  };
}

export function dropTasksOnView(
  actions: TaskActions,
  ids: readonly string[],
  view: TaskViewId,
  index: TaskIndex,
): void {
  const listId = getViewListId(view);
  const tag = getViewTag(view);

  if (listId) actions.moveToList(ids, listId);
  else if (tag) {
    const untagged = ids.filter((id) => {
      const task = index.data.tasks.get(id);
      return task && !hasTag(task, tag);
    });
    if (untagged.length > 0) actions.toggleTag(untagged, tag);
  } else if (view === "today") actions.schedule(ids, index.today);
  else if (view === "someday") actions.someday(ids);
  else if (view === "completed") actions.complete(ids);
}
