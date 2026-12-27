import type { RefObject } from "react";

import type { Calendar } from "../calendars/calendar.types";
import type { EventFormValues } from "./utils/eventForm";
import type { ReminderDefaults } from "./utils/eventReminders";
import type {
  CalendarEvent,
  CreatedSeries,
  CreateEventInput,
  CreateSeriesInput,
  RecurringOccurrence,
  ReminderChange,
  SeriesMutationResult,
  UpdateOccurrenceInput,
} from "./event.types";
import type { EventOverlayState } from "./eventOverlay.types";

export interface UseEventEditorOptions {
  state: EventOverlayState;
  events: readonly CalendarEvent[];
  busyRef: RefObject<boolean>;
  onSubmit: (
    input: CreateEventInput,
    eventId: string | null,
    reminders?: ReminderChange,
  ) => Promise<CalendarEvent>;
  onSaved: (event: CalendarEvent) => void;
  onCreateSeries?: (input: CreateSeriesInput) => Promise<CreatedSeries>;
  onRepeatEvent?: (id: string, input: CreateSeriesInput) => Promise<CreatedSeries>;
  onSeriesSaved?: (startDate: string) => void;
  onUpdateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>;
  calendars: readonly Calendar[];
  reminderDefaults: ReminderDefaults;
}

export interface DiscardConfirmation {
  token: string;
  request: string;
}

export type EventEditorErrorField =
  "title" | "location" | "description" | "date" | "repeat" | "form";

export type EventSaveDisposition = "stay" | "close";

export interface EventEditorSession {
  source: EventOverlayState;
  eventId: string | null;
  seriesId: string | null;
  occurrence: RecurringOccurrence | null;
  scopeChoice: EventSaveDisposition | null;
  confirmation: DiscardConfirmation | null;
  values: EventFormValues | null;
  baseline: EventFormValues | null;
  error: string;
  errorField?: EventEditorErrorField;
  saving: boolean;
}
