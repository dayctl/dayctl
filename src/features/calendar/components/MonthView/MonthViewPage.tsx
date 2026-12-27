import { memo, useMemo, useRef } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import type { CalendarEvent } from "../../../events/event.types";
import type { CalendarSelection } from "../../utils/calendarSelection";
import { useCalendarDraft } from "../CalendarDraft/calendarDraftContext";
import { MonthViewDay } from "./MonthViewDay";
import { MonthViewDraft } from "./MonthViewDraft";
import { getMonthWeekLayout } from "../../utils/monthWeekLayout";
import { useCalendarPeriodEvents } from "../../hooks/useCalendarPeriodEvents";
import { useMonthLaneCapacity } from "../../hooks/useMonthLaneCapacity";
import { MonthViewWeekEvents } from "./MonthViewWeekEvents";
import { getIsoWeek } from "../../../../shared/isoWeek";
import { addDays } from "../../../../shared/calendarDate";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";

interface MonthViewPageProps {
  periodKey: string;
  events: readonly CalendarEvent[];
  now: Date;
  selectedDate: Date | null;
  selectedEventId: string | null;
  selection: CalendarSelection | null;
  cursorEnabled: boolean;
  onSelectDate: (date: Date) => void;
  onCreateEvent: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onShowMore: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: Date) => void;
}

function MonthViewPageContent({
  periodKey,
  events,
  now,
  selectedDate,
  ...dayProps
}: MonthViewPageProps) {
  const weekStart = useWeekStart();
  const displayMonth = useMemo(() => calendarDateToLocalDate(periodKey), [periodKey]);
  const { days, eventIndex } = useCalendarPeriodEvents(periodKey, "month", weekStart, events);
  const { showWeekNumbers } = usePreferences().preferences;
  const active = useCalendarDraft(dayProps.selection);
  const draft = active?.kind === "all-day" ? active : null;
  const gridRef = useRef<HTMLDivElement>(null);
  const lanes = useMonthLaneCapacity(gridRef, periodKey);

  const weeks = useMemo(() => {
    const indexedDays = days.map((date) => ({
      date,
      events: eventIndex.byDate.get(getDateKey(date)) ?? [],
    }));

    return Array.from({ length: indexedDays.length / 7 }, (_, index) =>
      indexedDays.slice(index * 7, index * 7 + 7),
    );
  }, [days, eventIndex]);
  const layouts = useMemo(
    () => weeks.map((week) => getMonthWeekLayout(week, draft, lanes)),
    [weeks, draft, lanes],
  );
  const weekDays = useMemo(() => weeks.map((week) => week.map((day) => day.date)), [weeks]);
  const dayStyles = useMemo(
    () => days.map((_, index) => ({ gridColumn: (index % 7) + 1 })),
    [days],
  );

  return (
    <div
      ref={gridRef}
      style={{ "--month-lanes": lanes, "--month-week-count": weeks.length } as CSSProperties}
      className="month-view__grid grid min-h-0 min-w-0 flex-1 overflow-y-auto"
      data-weeks={weeks.length}
      role="group"
      aria-label="Calendar days"
    >
      {weeks.map((week, weekIndex) => {
        const layout = layouts[weekIndex];
        const isoWeek = getIsoWeek(addDays(week[0].date, weekStart === 0 ? 1 : 0));

        return (
          <div key={getDateKey(week[0].date)} className="month-view__week">
            {week.map((day, index) => (
              <MonthViewDay
                {...dayProps}
                key={getDateKey(day.date)}
                date={day.date}
                events={day.events}
                hiddenCount={layout.hiddenCounts[index]}
                selected={
                  selectedDate !== null && getDateKey(day.date) === getDateKey(selectedDate)
                }
                displayMonth={displayMonth}
                style={dayStyles[weekIndex * 7 + index]}
                weekNumber={showWeekNumbers && index === 0 ? isoWeek.week : undefined}
              />
            ))}

            <MonthViewWeekEvents
              days={weekDays[weekIndex]}
              now={now}
              events={layout.events}
              selectedEventId={dayProps.selectedEventId}
              onSelectEvent={dayProps.onSelectEvent}
            />

            {active?.kind === "all-day" && (
              <div className="month-view__draft-layer">
                <MonthViewDraft
                  days={week.map((day) => day.date)}
                  selection={active}
                  editing={!dayProps.selection}
                  lane={layout.draftLane ?? 0}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export const MonthViewPage = memo(MonthViewPageContent);
