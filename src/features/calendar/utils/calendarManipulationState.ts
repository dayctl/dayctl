import type { CalendarEvent } from "../../events/event.types";
import { isSameSelection } from "./calendarSelection";
import type { CalendarSelection } from "./calendarSelection";

export interface CalendarManipulationState {
  eventId: string | null;
  moving: boolean;
  preview: CalendarEvent | null;
  selection: CalendarSelection | null;
  releaseDate: string | null;
  invalid: boolean;
}

export function isSameManipulationState(
  previous: CalendarManipulationState | null,
  next: CalendarManipulationState,
): boolean {
  return (
    previous !== null &&
    previous.eventId === next.eventId &&
    previous.invalid === next.invalid &&
    previous.releaseDate === next.releaseDate &&
    previous.preview?.startsAt === next.preview?.startsAt &&
    previous.preview?.endsAt === next.preview?.endsAt &&
    isSameSelection(previous.selection, next.selection)
  );
}
