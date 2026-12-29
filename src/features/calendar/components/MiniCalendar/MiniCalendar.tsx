import { memo, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent } from "react";

import "./MiniCalendar.css";
import { usePageSlide } from "../../../../shared/usePageSlide";
import type { DayActivity } from "../../utils/dayActivity";
import { getDateForKey } from "../../../../shared/dateKeys";
import { formatFullCalendarDate } from "../../../../shared/formatters";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { getWeekdays } from "../../../../shared/weekdays";
import {
  getDateKey,
  getMonthDays,
  getToday,
  isSameDay,
  isSameMonth,
} from "../../../../shared/calendarDate";
import { addDays } from "../../../../shared/calendarDate";
import { getIsoWeek } from "../../../../shared/isoWeek";
import { useMonthNavigationGesture } from "../../../../design-system/components/DatePicker/useMonthNavigationGesture";
import { addMonths } from "../../../../shared/calendarDate";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { NavigationIndicator } from "../../../../design-system/components";

interface MiniCalendarProps {
  selectedDate: Date;
  displayedMonth: Date;
  onDisplayedMonthChange: (date: Date) => void;
  onSelectDate: (date: Date) => void;
  activity?: ReadonlyMap<string, DayActivity>;
}

export const MiniCalendar = memo(function MiniCalendar({
  selectedDate,
  displayedMonth,
  onDisplayedMonthChange,
  onSelectDate,
  activity,
}: MiniCalendarProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const keyboardMoveRef = useRef(false);

  const weekStart = useWeekStart();
  const { showWeekNumbers } = usePreferences().preferences;
  const dateFormat = useDateFormat();
  const today = getToday();
  const days = getMonthDays(displayedMonth, weekStart);
  usePageSlide(gridRef, displayedMonth.getFullYear() * 12 + displayedMonth.getMonth());
  useMonthNavigationGesture(gridRef, (direction) =>
    onDisplayedMonthChange(addMonths(displayedMonth, direction)),
  );

  useLayoutEffect(() => {
    if (!keyboardMoveRef.current) {
      return;
    }

    keyboardMoveRef.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>('[tabindex="0"]')
      ?.focus({ preventScroll: true });
  }, [selectedDate]);

  function handleDayKeyDown(event: KeyboardEvent<HTMLButtonElement>, date: Date) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) {
      return;
    }

    const target = getDateForKey(date, event.key, event.shiftKey, weekStart);

    if (!target) {
      return;
    }

    event.preventDefault();
    keyboardMoveRef.current = true;
    onSelectDate(target);
  }

  return (
    <section className="select-none px-3 py-1" aria-label="Mini calendar">
      <div
        className="mini-calendar__weekdays mb-1 grid gap-0.5 text-center text-xs text-secondary"
        data-week-numbers={showWeekNumbers}
        aria-hidden="true"
      >
        {showWeekNumbers && <span aria-hidden="true" />}
        {getWeekdays(weekStart).map((day) => (
          <span key={day.long} className="grid h-6 place-items-center" title={day.long}>
            {day.short.slice(0, 1)}
          </span>
        ))}
      </div>

      <div
        ref={gridRef}
        className="mini-calendar__grid relative grid gap-0.5"
        data-week-numbers={showWeekNumbers}
        data-swipe-ignore
        data-region-grid
        role="group"
        aria-label="Choose a date"
      >
        <NavigationIndicator
          active={getDateKey(selectedDate)}
          className={`mini-calendar__selection-indicator${isSameDay(selectedDate, today) ? " mini-calendar__selection-indicator--today" : ""}`}
        />
        {Array.from({ length: 6 }, (_, index) => days.slice(index * 7, index * 7 + 7)).flatMap(
          (week) => [
            ...(showWeekNumbers
              ? [
                  <span
                    key={`week-${getDateKey(week[0])}`}
                    className="mini-calendar__week-number"
                    aria-label={`ISO week ${getIsoWeek(addDays(week[0], weekStart === 0 ? 1 : 0)).week}`}
                  >
                    {String(getIsoWeek(addDays(week[0], weekStart === 0 ? 1 : 0)).week).padStart(
                      2,
                      "0",
                    )}
                  </span>,
                ]
              : []),
            ...week.map((date) => {
              const selected = isSameDay(date, selectedDate);
              const currentDay = isSameDay(date, today);
              const outside = !isSameMonth(date, displayedMonth);
              const day = activity?.get(getDateKey(date));

              return (
                <button
                  key={getDateKey(date)}
                  type="button"
                  className="relative z-[1] grid size-7 min-w-0 cursor-pointer place-items-center justify-self-center rounded-round border-0 bg-transparent p-0 text-xs tabular-nums text-primary hover:bg-surface-hover focus-visible:bg-focus-background data-[outside=true]:text-tertiary data-[today=true]:bg-accent data-[today=true]:font-semibold data-[today=true]:text-accent-foreground data-[today=true]:aria-pressed:bg-transparent aria-pressed:font-semibold pointer-coarse:size-9"
                  data-outside={outside}
                  data-today={currentDay}
                  data-region-item
                  data-navigation-id={getDateKey(date)}
                  data-drop-date={getDateKey(date)}
                  aria-pressed={selected}
                  aria-current={currentDay ? "date" : undefined}
                  aria-label={formatFullCalendarDate(date, dateFormat)}
                  aria-description={
                    day && `${day.eventCount} ${day.eventCount === 1 ? "event" : "events"}`
                  }
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelectDate(date)}
                  onKeyDown={(event) => handleDayKeyDown(event, date)}
                >
                  {date.getDate()}
                  {day && (
                    <span className="mini-calendar__activity" aria-hidden="true">
                      {day.eventColors.map((color) => (
                        <span key={color} style={{ background: color }} />
                      ))}
                    </span>
                  )}
                </button>
              );
            }),
          ],
        )}
      </div>
    </section>
  );
});
