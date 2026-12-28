import { useCallback, useState } from "react";

import type { CalendarView } from "../calendar.types";
import { getAllDaySelection, getTimedSelection } from "../utils/calendarSelection";
import type { CalendarSelection, CalendarTimePoint } from "../utils/calendarSelection";

export type VisualMode = "visual" | "visualLine";

interface VisualState {
  mode: VisualMode;
  view: CalendarView;
  anchor: CalendarTimePoint;
}

export function getVisualSelection(
  state: Pick<VisualState, "mode" | "anchor"> | null,
  view: CalendarView,
  cursor: CalendarTimePoint,
): CalendarSelection | null {
  if (!state) {
    return null;
  }

  return state.mode === "visualLine" || view === "month"
    ? getAllDaySelection(state.anchor.date, cursor.date)
    : getTimedSelection(state.anchor, cursor);
}

export function useVisualSelection(view: CalendarView, suspended: boolean) {
  const [state, setState] = useState<VisualState | null>(null);

  if (state && (suspended || state.view !== view)) {
    setState(null);
  }

  const active = state && !suspended && state.view === view ? state : null;

  const start = useCallback(
    (mode: VisualMode, cursor: CalendarTimePoint) =>
      setState((current) =>
        current?.mode === mode ? null : { mode, view, anchor: current?.anchor ?? cursor },
      ),
    [view],
  );

  const clear = useCallback(() => setState(null), []);

  return { active, mode: active?.mode ?? null, start, clear };
}
