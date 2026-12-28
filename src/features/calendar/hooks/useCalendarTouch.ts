import { useState } from "react";
import type { RefObject } from "react";

import type { DragSensitivity } from "../../../app/preferences/preferenceOptions";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import type { CalendarDragHandler } from "../utils/calendarGesture.types";
import { getSlotSelection } from "../utils/calendarSelection";
import type { TimedCalendarSelection } from "../utils/calendarSelection";
import { getSlotMinute } from "../utils/timeGridGeometry";
import { useCalendarContextMenu } from "./useCalendarContextMenu";
import { useCalendarGestures } from "./useCalendarGestures";

interface UseCalendarTouchOptions {
  gestureRef: RefObject<HTMLDivElement | null>;
  alignmentRevision: number;
  navigationEnabled: boolean;
  snap: boolean;
  dragSensitivity: DragSensitivity;
  longPressDrag: boolean;
  onNavigationStart: () => void;
  onSwipe: (direction: -1 | 1, count?: number) => void;
  onSelectDay: (date: Date) => void;
  onCreate: (date: Date, startMinute?: number) => void;
  onDrag?: CalendarDragHandler;
  menu: Parameters<typeof useCalendarContextMenu>[0];
}

export function useCalendarTouch({
  gestureRef,
  alignmentRevision,
  navigationEnabled,
  snap,
  dragSensitivity,
  longPressDrag,
  onNavigationStart,
  onSwipe,
  onSelectDay,
  onCreate,
  onDrag,
  menu,
}: UseCalendarTouchOptions) {
  const contextMenu = useCalendarContextMenu(menu);
  const [slot, setSlot] = useState<TimedCalendarSelection | null>(null);
  const [resizeEventId, setResizeEventId] = useState<string | null>(null);

  useCalendarGestures(
    gestureRef,
    {
      navigationEnabled,
      snap,
      dragSensitivity,
      longPressDrag,
      onNavigationStart,
      onSwipe: (direction, count) => {
        setSlot(null);
        setResizeEventId(null);
        onSwipe(direction, count);
      },

      onTap: (target, clientY) => {
        const { date, gesture } = target.dataset;

        if (!date) {
          return;
        }

        if (resizeEventId) {
          setResizeEventId(null);
          return;
        }

        if (gesture === "day") {
          onSelectDay(calendarDateToLocalDate(date));
        } else if (gesture === "slot") {
          setSlot(getSlotSelection(date, getSlotMinute(target, clientY)));
        }
      },

      onLongPress: (target, clientY, clientX) => {
        const { date, gesture } = target.dataset;

        if (!date) {
          return;
        }

        if (gesture === "event") {
          contextMenu.open(target, clientX, clientY, "touch");
          return;
        }

        setSlot(null);

        onCreate(
          calendarDateToLocalDate(date),
          gesture === "slot" ? getSlotMinute(target, clientY) : undefined,
        );
      },

      onDrag: onDrag
        ? (phase, session) => {
            if (phase === "start") {
              setSlot(null);
            }

            onDrag(phase, session);
          }
        : undefined,
    },
    alignmentRevision,
  );

  return {
    slot,
    resizeEventId,
    resize: setResizeEventId,
    contextMenu,
  };
}
