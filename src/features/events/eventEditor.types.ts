import type { EventFormValues } from "./utils/eventForm";
import type { RecurringOccurrence } from "./event.types";
import type { EventOverlayState } from "./eventOverlay.types";

export interface DiscardConfirmation {
  token: string;
  request: string;
}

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
  saving: boolean;
}
