import type { CalendarEvent } from "../../events/event.types";
import type { DRAG_THRESHOLD_SCALE } from "./calendarGestureConfig";

export interface CalendarPointerPosition {
  x: number;
  y: number;
}

export type CalendarManipulationKind = "move" | "resize-start" | "resize-end" | "create";

export interface CalendarDragSession {
  kind: CalendarManipulationKind;
  eventId: string;
  sourceDate: string;
  origin: CalendarPointerPosition;
  position: CalendarPointerPosition;
  incoming?: { event: CalendarEvent; element: HTMLElement };
}

export type CalendarDragPhase = "start" | "move" | "end" | "cancel";

export type CalendarDragHandler = (phase: CalendarDragPhase, session: CalendarDragSession) => void;

export interface CalendarGestureHandlers {
  onSwipe: (direction: -1 | 1, count?: number) => void;
  navigationEnabled?: boolean;
  snap?: boolean;
  dragSensitivity?: keyof typeof DRAG_THRESHOLD_SCALE;
  longPressDrag?: boolean;
  onNavigationStart?: () => void;
  onTap: (target: HTMLElement, clientY: number) => void;
  onLongPress: (target: HTMLElement, clientY: number, clientX: number) => void;
  onDrag?: CalendarDragHandler;
}

export type CalendarGesturePhase = "pending" | "armed" | "swiping" | "manipulating";
