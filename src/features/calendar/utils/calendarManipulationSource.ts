import type { CalendarEvent } from "../../events/event.types";
import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import type { CalendarDragSession } from "./calendarGesture.types";
import { canGrab, getGrabOffset, resolveManipulation } from "./calendarManipulation";
import type { CalendarManipulationSource } from "./calendarManipulation";
import { getColumnMinute, getDropCell, getDropTarget } from "./timeGridDrag";

export function createManipulationSource(
  root: HTMLElement,
  session: CalendarDragSession,
  events: readonly CalendarEvent[],
): CalendarManipulationSource | null {
  if (session.incoming) {
    return {
      kind: "move",
      event: session.incoming.event,
      type: "slot",
      date: session.sourceDate,
      grabOffset: 0,
      incoming: true,
    };
  }

  const origin = getDropTarget(getDropCell(root, session.origin), session.origin.y);
  const originMinute = getColumnMinute(root, session.sourceDate, session.origin.y);
  const grab = { date: session.sourceDate, minute: originMinute ?? 0 };

  if (session.kind === "create") {
    if (!origin || (origin.type === "slot" && originMinute === null)) return null;

    return { kind: "create", type: origin.type, origin: grab };
  }

  const event = events.find((item) => item.id === session.eventId);
  const type = session.kind === "move" ? origin?.type : "slot";

  if (!event || !type || !canGrab(event, session.kind, type)) return null;

  return {
    kind: session.kind,
    event,
    type,
    date: session.sourceDate,
    grabOffset: getGrabOffset(event, grab),
  };
}

export function resolveManipulationAt(
  root: HTMLElement,
  source: CalendarManipulationSource,
  point: EventAnchorPoint,
  snapMinutes: number,
) {
  const cell = getDropCell(root, point);
  const drop = getDropTarget(cell, point.y);

  return { cell, drop, ...resolveManipulation(source, drop, snapMinutes) };
}
