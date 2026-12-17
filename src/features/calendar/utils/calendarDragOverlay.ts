import type { CalendarDragSession, CalendarPointerPosition } from "./calendarGesture.types";

export function createCalendarDragOverlay(root: HTMLElement, session: CalendarDragSession) {
  const source = document
    .elementFromPoint(session.origin.x, session.origin.y)
    ?.closest<HTMLElement>(".time-grid__event");

  if (!source || !root.contains(source)) return null;
  if (source.dataset.eventId !== session.eventId) return null;

  const bounds = source.getBoundingClientRect();
  const offsetX = session.origin.x - bounds.left;
  const offsetY = session.origin.y - bounds.top;
  const element = document.createElement("div");

  element.className = "calendar-drag-overlay ds-event";
  element.setAttribute("aria-hidden", "true");
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;
  element.style.setProperty(
    "--calendar-color",
    getComputedStyle(source).getPropertyValue("--calendar-color"),
  );

  element.textContent = source.querySelector(".time-grid__event-title")?.textContent ?? "";

  document.body.append(element);

  function move(position: CalendarPointerPosition) {
    element.style.transform = `translate3d(${position.x - offsetX}px, ${position.y - offsetY}px, 0)`;
  }

  move(session.position);

  return {
    move,
    dispose: () => element.remove(),
  };
}
