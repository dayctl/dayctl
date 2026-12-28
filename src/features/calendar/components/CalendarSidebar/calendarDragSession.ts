import { applicationOperationLock } from "../../../../shared/applicationOperationLock";
import { createDragOverlay } from "../../../../shared/interactions/dragOverlay";
import type { PointerPosition } from "../../../../shared/interactions/dragOverlay";
import { autoscrollStep } from "../../../../shared/interactions/sortableGeometry";
import { createSortablePreview } from "../../../../shared/interactions/sortablePreview";

export interface CalendarDrop {
  list: string;
  before: string | null;
}

interface CalendarDragOptions {
  container: HTMLElement;
  source: HTMLElement;
  origin: PointerPosition;
  accepts: (list: string) => boolean;
  commit: (drop: CalendarDrop) => void;
}

interface DropPlace extends CalendarDrop {
  marked: HTMLElement;
  x: number;
  y: number;
}

export type CalendarDragSession = ReturnType<typeof startCalendarDrag>;

export function startCalendarDrag({
  container,
  source,
  origin,
  accepts,
  commit,
}: CalendarDragOptions) {
  const scroller = container.closest<HTMLElement>(".calendar-sidebar__body");
  const release = applicationOperationLock.begin();
  const overlay = createDragOverlay({
    source,
    origin,
    position: origin,
    element: createSortablePreview(source),
  });
  let pointer = origin;
  let place: DropPlace | null = null;
  let frame = requestAnimationFrame(scroll);
  source.dataset.calendarDragged = "true";

  function findPlace(): DropPlace | null {
    const list = document
      .elementFromPoint(pointer.x, pointer.y)
      ?.closest<HTMLElement>("[data-calendar-list]");
    const id = list?.dataset.calendarList;
    if (!list || !id || !container.contains(list) || !accepts(id)) return null;

    const rows = [...list.querySelectorAll<HTMLElement>("[data-calendar-id]")].filter(
      (row) => row !== source && row.getClientRects().length > 0,
    );
    const next = rows.find((row) => {
      const { top, height } = row.getBoundingClientRect();
      return pointer.y < top + height / 2;
    });
    const bounds = (next ?? rows[rows.length - 1] ?? list).getBoundingClientRect();

    return {
      list: id,
      before: next?.dataset.calendarId ?? null,
      marked: next ?? list,
      x: bounds.left,
      y: next ? bounds.top : bounds.bottom,
    };
  }

  function update() {
    delete place?.marked.dataset.calendarDrop;
    place = findPlace();
    if (place) place.marked.dataset.calendarDrop = place.before ? "before" : "end";
  }

  function scroll() {
    if (scroller) {
      const { top, bottom } = scroller.getBoundingClientRect();
      const step = autoscrollStep(pointer.y, top, bottom);
      if (step) {
        scroller.scrollTop += step;
        update();
      }
    }
    frame = requestAnimationFrame(scroll);
  }

  function clear() {
    cancelAnimationFrame(frame);
    delete place?.marked.dataset.calendarDrop;
    delete source.dataset.calendarDragged;
    release?.();
  }

  return {
    move(position: PointerPosition) {
      pointer = position;
      overlay.move(position);
      update();
    },
    drop(done: () => void) {
      const target = place;
      cancelAnimationFrame(frame);
      overlay.finish(target ? "drop" : "cancel", target ?? undefined, () => {
        clear();
        if (target) commit({ list: target.list, before: target.before });
        done();
      });
    },
    cancel(done: () => void) {
      cancelAnimationFrame(frame);
      overlay.finish("cancel", undefined, () => {
        clear();
        done();
      });
    },
    dispose() {
      overlay.dispose();
      clear();
    },
  };
}
