import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { IconButton } from "../../../../design-system/components";
import { addMonths, getDateKey, getMonthDays, isSameMonth } from "../../../../shared/calendarDate";
import { useStableCallback } from "../../../../shared/useStableCallback";
import { MiniCalendar } from "../MiniCalendar/MiniCalendar";
import { CalendarSidebarSection } from "./CalendarSidebarSection";
import type { CalendarSidebarSectionMove } from "./CalendarSidebarSection";
import { useBrowsedMonthEvents } from "../../hooks/useBrowsedMonthEvents";
import type { DayActivitySource } from "../../hooks/useBrowsedMonthEvents";
import { getDayActivity } from "../../utils/dayActivity";
import type { CalendarEvent } from "../../../events/event.types";
import type { Calendar } from "../../../calendars/calendar.types";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

interface CalendarSidebarMiniCalendarProps {
  selectedDate: Date;
  expanded: boolean;
  onToggle: () => void;
  onSelectDate: (date: Date) => void;
  move: CalendarSidebarSectionMove;
  events: readonly CalendarEvent[];
  activitySource?: DayActivitySource;
  calendars: readonly Calendar[];
}

export function CalendarSidebarMiniCalendar({
  selectedDate,
  expanded,
  onToggle,
  onSelectDate,
  move,
  events,
  activitySource,
  calendars,
}: CalendarSidebarMiniCalendarProps) {
  const selectedDateKey = getDateKey(selectedDate);
  const [monthState, setMonthState] = useState({ selectedDateKey, date: selectedDate });
  const displayedMonth =
    monthState.selectedDateKey === selectedDateKey ? monthState.date : selectedDate;
  const setDisplayedMonth = useStableCallback((date: Date) =>
    setMonthState({ selectedDateKey, date }),
  );

  const { activityIndicators } = usePreferences().preferences;
  const weekStart = useWeekStart();
  const browsedMonth =
    expanded && activityIndicators && !isSameMonth(displayedMonth, selectedDate)
      ? getDateKey(new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), 1))
      : null;
  const browsedEvents = useBrowsedMonthEvents(activitySource, browsedMonth);

  const activity = useMemo(() => {
    if (!activityIndicators) return undefined;
    const colors = new Map(
      calendars.filter(({ visible }) => visible).map(({ id, color }) => [id, color]),
    );

    return getDayActivity(browsedEvents ?? events, getMonthDays(displayedMonth, weekStart), colors);
  }, [activityIndicators, browsedEvents, events, calendars, displayedMonth, weekStart]);

  return (
    <CalendarSidebarSection
      move={move}
      title={monthFormatter.format(displayedMonth)}
      expanded={expanded}
      onToggle={onToggle}
      actions={
        <>
          <IconButton
            icon={ChevronLeft}
            size="compact"
            aria-label="Previous month"
            onClick={() => setDisplayedMonth(addMonths(displayedMonth, -1))}
          />

          <IconButton
            icon={ChevronRight}
            size="compact"
            aria-label="Next month"
            onClick={() => setDisplayedMonth(addMonths(displayedMonth, 1))}
          />
        </>
      }
    >
      <MiniCalendar
        selectedDate={selectedDate}
        displayedMonth={displayedMonth}
        onDisplayedMonthChange={setDisplayedMonth}
        onSelectDate={onSelectDate}
        activity={activity}
      />
    </CalendarSidebarSection>
  );
}
