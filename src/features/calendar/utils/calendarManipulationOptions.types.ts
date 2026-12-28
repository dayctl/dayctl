import type { RefObject } from "react";

import type { DateFormat } from "../../../shared/dateFormat";
import type { TimeFormat } from "../../../shared/formatters";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import type { CalendarSelection } from "./calendarSelection";

export interface CalendarManipulationOptions {
  rootRef: RefObject<HTMLElement | null>;
  events: readonly CalendarEvent[];
  enabled: boolean;
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  haptics: boolean;
  snapMinutes: number;
  isSaving: (eventId: string) => boolean;
  onSourceChange: (event: CalendarEvent | null) => void;
  onCommit: (before: CalendarEvent, input: CreateEventInput) => void;
  onSelectRange: (
    selection: CalendarSelection,
    releaseDate: string,
    releasePoint: EventAnchorPoint,
  ) => void;
}
