import { createDragOverlay } from "../../../shared/interactions/dragOverlay";
import type { PointerPosition } from "../../../shared/interactions/dragOverlay";
import { createSortablePreview } from "../../../shared/interactions/sortablePreview";
import type { CalendarDragSession } from "./calendarGesture.types";
import { cloneEventElement } from "./eventGhost";

const MINIMUM_TIMED_HEIGHT = 36;
const VIEWPORT_MARGIN = 8;
const VISIBLE_PAGE = ':is([data-pager-visible="true"], [data-pager-current])';

function distanceTo(element: HTMLElement, point: PointerPosition) {
  const { left, right, top, bottom } = element.getBoundingClientRect();

  return Math.hypot(
    Math.max(left - point.x, 0, point.x - right),
    Math.max(top - point.y, 0, point.y - bottom),
  );
}

export function findDroppedEvent(
  root: HTMLElement,
  eventId: string,
  point: PointerPosition,
): HTMLElement | null {
  const preview = root.querySelectorAll<HTMLElement>(`${VISIBLE_PAGE} .time-grid__drag-preview`);
  const candidates = preview.length
    ? preview
    : root.querySelectorAll<HTMLElement>(
        `${VISIBLE_PAGE} [data-gesture="event"][data-event-id="${CSS.escape(eventId)}"]`,
      );

  return [...candidates].reduce<HTMLElement | null>(
    (nearest, element) =>
      !nearest || distanceTo(element, point) < distanceTo(nearest, point) ? element : nearest,
    null,
  );
}

export function createCalendarDragOverlay(root: HTMLElement, session: CalendarDragSession) {
  const { incoming } = session;
  const source =
    incoming?.element ??
    document
      .elementFromPoint(session.origin.x, session.origin.y)
      ?.closest<HTMLElement>(".time-grid__event, .month-view__event");

  if (!source) return null;
  if (!incoming && (!root.contains(source) || source.dataset.eventId !== session.eventId)) {
    return null;
  }

  const element = incoming ? createSortablePreview(source) : cloneEventElement(source);
  const time = element.querySelector(".time-grid__event-time");
  const destination = document.createElement("span");

  destination.className = "calendar-drag-overlay__destination";
  element.append(destination);
  element.classList.add("calendar-drag-overlay");

  const overlay = createDragOverlay({
    source,
    origin: session.origin,
    position: session.position,
    element,
    minimumHeight: time ? MINIMUM_TIMED_HEIGHT : 0,
  });

  const bounds = source.getBoundingClientRect();
  let hidden: HTMLElement | null = null;
  let position = session.position;
  let badge = new DOMRect();

  function keepDestinationVisible() {
    const left = position.x - session.origin.x + bounds.left;
    const top = position.y - session.origin.y + bounds.top + badge.y;
    const x = Math.min(left, window.innerWidth - VIEWPORT_MARGIN - badge.width);
    const y = Math.min(top, window.innerHeight - VIEWPORT_MARGIN - badge.height);

    destination.style.translate = `${Math.max(VIEWPORT_MARGIN, x) - left}px ${y - top}px`;
  }

  function markSources() {
    root
      .querySelectorAll(`[data-event-id="${CSS.escape(session.eventId)}"]:not([data-drag-source])`)
      .forEach((item) => item.setAttribute("data-drag-source", ""));
  }

  function release() {
    root
      .querySelectorAll("[data-drag-source]")
      .forEach((item) => item.removeAttribute("data-drag-source"));
  }

  markSources();

  function reveal() {
    hidden?.removeAttribute("data-settling");
    hidden = null;
  }

  return {
    move(point: PointerPosition) {
      position = point;
      overlay.move(point);
      keepDestinationVisible();
    },
    markSources,
    setDestination(label: string, beside = false) {
      element.toggleAttribute("data-beside-pointer", beside);
      if (destination.textContent === label) return;
      destination.textContent = label;
      badge = new DOMRect(
        0,
        destination.offsetTop,
        destination.offsetWidth,
        destination.offsetHeight,
      );
      keepDestinationVisible();
    },
    setTime(label: string) {
      if (time && time.textContent !== label) time.textContent = label;
    },
    finish(
      outcome: "drop" | "cancel",
      dropped: HTMLElement | null = null,
      destinationBounds?: DOMRect,
    ) {
      const target = outcome === "drop" ? dropped : source.isConnected ? source : null;

      release();
      element.removeAttribute("data-beside-pointer");
      destination.remove();
      hidden = target;
      hidden?.setAttribute("data-settling", "");
      overlay.finish(outcome, target?.getBoundingClientRect() ?? destinationBounds, reveal);
    },
    dispose() {
      release();
      reveal();
      overlay.dispose();
    },
  };
}
