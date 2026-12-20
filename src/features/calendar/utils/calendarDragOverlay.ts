import { createDragOverlay } from "../../../shared/interactions/dragOverlay";
import type { CalendarDragSession } from "./calendarGesture.types";

export function createCalendarDragOverlay(root: HTMLElement, session: CalendarDragSession) {
  const source = document
    .elementFromPoint(session.origin.x, session.origin.y)
    ?.closest<HTMLElement>(".time-grid__event");

  if (!source || !root.contains(source)) return null;
  if (source.dataset.eventId !== session.eventId) return null;

  const element = document.createElement("div");

  element.className = "calendar-drag-overlay calendar-type ds-event";
  element.style.setProperty(
    "--calendar-color",
    getComputedStyle(source).getPropertyValue("--calendar-color"),
  );
  element.textContent = source.querySelector(".time-grid__event-title")?.textContent ?? "";

  return createDragOverlay({
    source,
    origin: session.origin,
    position: session.position,
    element,
  });
}
