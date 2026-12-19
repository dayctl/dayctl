import { isMotionEnabled } from "../../../shared/motion";
import type { CalendarDragSession, CalendarPointerPosition } from "./calendarGesture.types";

export function createCalendarDragOverlay(root: HTMLElement, session: CalendarDragSession) {
  const source = document
    .elementFromPoint(session.origin.x, session.origin.y)
    ?.closest<HTMLElement>(".time-grid__event");

  if (!source || !root.contains(source)) return null;
  if (source.dataset.eventId !== session.eventId) return null;

  document.querySelectorAll(".calendar-drag-overlay").forEach((stale) => {
    stale.getAnimations?.().forEach((animation) => animation.cancel());
    stale.remove();
  });

  const bounds = source.getBoundingClientRect();
  const offsetX = session.origin.x - bounds.left;
  const offsetY = session.origin.y - bounds.top;
  const element = document.createElement("div");

  element.className = "calendar-drag-overlay ds-event";
  element.setAttribute("aria-hidden", "true");
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;
  element.style.setProperty("--drag-origin-x", `${offsetX}px`);
  element.style.setProperty("--drag-origin-y", `${offsetY}px`);
  element.style.setProperty(
    "--calendar-color",
    getComputedStyle(source).getPropertyValue("--calendar-color"),
  );

  element.textContent = source.querySelector(".time-grid__event-title")?.textContent ?? "";

  document.body.append(element);

  function move(position: CalendarPointerPosition) {
    element.style.translate = `${position.x - offsetX}px ${position.y - offsetY}px`;
  }

  move(session.position);

  function finish(outcome: "drop" | "cancel") {
    if (!isMotionEnabled() || !element.isConnected || typeof element.animate !== "function") {
      element.remove();
      return;
    }

    const animation =
      outcome === "cancel"
        ? element.animate(
            [
              { translate: element.style.translate },
              { translate: `${bounds.left}px ${bounds.top}px`, scale: "1" },
            ],
            { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" },
          )
        : element.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 180,
            easing: "ease-out",
            fill: "forwards",
          });

    animation.onfinish = animation.oncancel = () => element.remove();
  }

  return {
    move,
    finish,
    dispose: () => {
      element.getAnimations?.().forEach((animation) => animation.cancel());
      element.remove();
    },
  };
}
