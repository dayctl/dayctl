import type { EventEditorSequence } from "./keyboard/useEventEditorSequence";

export interface EventDraft {
  date: Date;
  endDate: Date;
  startTime: string;
  endTime: string;
  calendarId?: string;
  allDay?: boolean;
  title?: string;
  description?: string;
  location?: string;
  reminders?: readonly number[];
}

export interface EventAnchor {
  source: "calendar" | "timeline";
  date: string;
}

export interface EventAnchorPoint {
  x: number;
  y: number;
}

export type EventOverlayState =
  | { mode: "closed" }
  | {
      mode: "create";
      draft: EventDraft;
      anchorDate?: string;
      anchorPoint?: EventAnchorPoint;
    }
  | {
      mode: "details";
      eventId: string;
      anchor: EventAnchor;
      deleteConfirmation?: boolean;
    }
  | {
      mode: "edit";
      eventId: string;
      anchor: EventAnchor;
    };

export type OpenEventOverlayState = Exclude<EventOverlayState, { mode: "closed" }>;

export type EventEditorMode = "normal" | "insert" | "command";

export type EventEditorKeyboardContext = {
  mode: EventEditorMode;
  setMode: (mode: EventEditorMode) => void;
  sequence: EventEditorSequence;
};
