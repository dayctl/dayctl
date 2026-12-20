import { useCallback, useMemo, useState } from "react";

import type { CommandRegistry } from "../../../app/commands/command.types";
import { useVisibleHours } from "../../../app/preferences/useVisibleHours";
import type { CalendarView } from "../calendar.types";
import { moveCursor } from "../utils/calendarCursor";
import type { CursorAxis, CursorMotion } from "../utils/calendarCursor";
import { FULL_DAY_RANGE, snapGridMinute } from "../utils/timeGridGeometry";
import { getMinuteOfDay } from "../utils/timeGridLayout";

interface CalendarCursorOptions {
  selectedDate: Date;
  view: CalendarView;
  lineWise: boolean;
  selectVisibleDate: (date: Date) => void;
}

export function useCalendarCursor({
  selectedDate,
  view,
  lineWise,
  selectVisibleDate,
}: CalendarCursorOptions) {
  const { startMinute, endMinute } = useVisibleHours();
  const [storedMinute, setMinuteState] = useState(() => getMinuteOfDay(new Date()));

  const axis: CursorAxis = view === "month" || lineWise ? "week" : "time";

  const range = useMemo(
    () => (axis === "time" ? { startMinute, endMinute } : FULL_DAY_RANGE),
    [axis, startMinute, endMinute],
  );

  const minute = snapGridMinute(storedMinute, "floor", range);

  const setMinute = useCallback(
    (next: number) => setMinuteState(snapGridMinute(next, "floor", FULL_DAY_RANGE)),
    [],
  );

  const move = useCallback(
    (motion: CursorMotion) => {
      const next = moveCursor({ date: selectedDate, minute }, motion, axis, range);

      setMinuteState(next.minute);

      if (next.date !== selectedDate) {
        selectVisibleDate(next.date);
      }
    },
    [axis, minute, range, selectedDate, selectVisibleDate],
  );

  const commands = useMemo<CommandRegistry>(
    () => ({
      "calendar.nextDay": {
        label: "Next day",
        execute: (count = 1) => move({ kind: "day", steps: count }),
      },
      "calendar.previousDay": {
        label: "Previous day",
        execute: (count = 1) => move({ kind: "day", steps: -count }),
      },
      "calendar.nextSlot": {
        label: "Next time slot",
        execute: (count = 1) => move({ kind: "vertical", steps: count }),
      },
      "calendar.previousSlot": {
        label: "Previous time slot",
        execute: (count = 1) => move({ kind: "vertical", steps: -count }),
      },
      "calendar.firstSlot": {
        label: "First time slot",
        enabled: axis === "time",
        execute: () => move({ kind: "edge", edge: "first" }),
      },
      "calendar.lastSlot": {
        label: "Last time slot",
        enabled: axis === "time",
        execute: () => move({ kind: "edge", edge: "last" }),
      },
    }),
    [move, axis],
  );

  return { minute, setMinute, commands };
}
