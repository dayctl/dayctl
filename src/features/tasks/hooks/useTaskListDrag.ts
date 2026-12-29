import type { RefObject } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { createDragOverlay } from "../../../shared/interactions/dragOverlay";
import type { PointerPosition } from "../../../shared/interactions/dragOverlay";
import { autoscrollStep } from "../../../shared/interactions/sortableGeometry";
import { createSortablePreview } from "../../../shared/interactions/sortablePreview";
import { usePointerDrag } from "../../../shared/interactions/usePointerDrag";
import { dropTasksOnView, getTaskDrop } from "../utils/taskDrop";
import type { TaskDrop } from "../utils/taskDrop";
import { hasManualOrder } from "../utils/taskViewState";
import type { TasksController } from "./useTasksController";

export function useTaskListDrag(container: RefObject<HTMLElement | null>, tasks: TasksController) {
  const blockDuration = usePreferences().preferences.taskBlockDuration;

  usePointerDrag(container, "[data-task-id]", (source, origin) => {
    const id = source.dataset.taskId ?? "";
    const { view, index, actions, selection } = tasks;
    const parentId = index.data.tasks.get(id)?.parentId ?? null;
    const list = container.current;
    if (!list || tasks.editing) return null;

    const picked = selection.targets.includes(id) ? selection.targets : [id];
    const ids = picked.filter((other) => index.data.tasks.get(other)?.parentId === parentId);
    const sortable = parentId !== null || hasManualOrder(view.view, view.sort, view.grouping);
    const overlay = createDragOverlay({
      source,
      origin,
      position: origin,
      element: createSortablePreview(source),
    });
    const rows = ids.flatMap((other) => document.getElementById(`task-${other}`) ?? []);
    let pointer = origin;
    let drop: TaskDrop | null = null;
    let frame = requestAnimationFrame(scroll);

    rows.forEach((row) => (row.dataset.dragged = ""));

    function update() {
      delete drop?.element.dataset.drop;
      drop = getTaskDrop(pointer, { ids, index, parentId, sortable });
      if (!drop) return;
      const mark = drop.kind === "place" ? drop.side : drop.kind;
      drop.element.dataset.drop = mark === "view" ? "into" : mark;
    }

    function scroll() {
      const { top, bottom, left, right } = list!.getBoundingClientRect();
      const inside = pointer.x >= left && pointer.x <= right;
      const step = inside ? autoscrollStep(pointer.y, top, bottom) : 0;
      if (step) {
        list!.scrollTop += step;
        update();
      }
      frame = requestAnimationFrame(scroll);
    }

    function finish(target: TaskDrop | null) {
      cancelAnimationFrame(frame);
      delete drop?.element.dataset.drop;
      rows.forEach((row) => delete row.dataset.dragged);
      overlay.finish(target ? "drop" : "cancel", target?.element.getBoundingClientRect());
    }

    return {
      move: (position: PointerPosition) => {
        pointer = position;
        overlay.move(position);
        update();
      },
      drop: () => {
        const target = drop;
        finish(target);
        if (target?.kind === "place") actions.place(ids, target.id, target.side);
        if (target?.kind === "time") {
          for (const taskId of ids) {
            const estimate = index.data.tasks.get(taskId)?.estimateMinutes;
            actions.addBlock(taskId, { ...target, duration: estimate ?? blockDuration });
          }
        }
        if (target?.kind === "view") dropTasksOnView(actions, ids, target.view, index);
      },
      cancel: () => finish(null),
    };
  });
}
