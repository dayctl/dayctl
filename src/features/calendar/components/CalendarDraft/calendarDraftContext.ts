import { createContext, useContext } from "react";

import { EventEditorContext } from "../../../events/components/EventOverlay/eventEditorContext";
import { DRAFT_TITLE } from "../../utils/calendarSelectionDraft";
import type { CalendarSelection } from "../../utils/calendarSelection";

export const CalendarDraftContext = createContext<CalendarSelection | null>(null);

export function useCalendarDraft(
  gesture: CalendarSelection | null = null,
): CalendarSelection | null {
  const editor = useContext(CalendarDraftContext);

  return gesture ?? editor;
}

export function useCalendarDraftTitle(): string {
  const editor = useContext(EventEditorContext);

  return editor?.values?.title.trim() || DRAFT_TITLE;
}
