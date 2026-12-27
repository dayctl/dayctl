import type { KeyboardEvent } from "react";
import { useRef } from "react";

import type { WeekStart } from "../../../shared/calendarDate";
import {
  getDateKey,
  getMonthDays,
  getToday,
  isSameDay,
  isSameMonth,
} from "../../../shared/calendarDate";
import { getDateForKey } from "../../../shared/dateKeys";
import { formatFullCalendarDate } from "../../../shared/formatters";
import type { DateFormat } from "../../../shared/dateFormat";
import { getWeekdays } from "../../../shared/weekdays";
import { addDays } from "../../../shared/calendarDate";
import { getIsoWeek } from "../../../shared/isoWeek";
import { useMonthNavigationGesture } from "./useMonthNavigationGesture";
import { isWithinRange, parseDate } from "./datePickerDates";
import type { DateRange } from "./datePickerDates";
import type { DatePickerState } from "./useDatePicker";

interface DatePickerCalendarProps {
  picker: DatePickerState;
  range: DateRange;
  value: string;
  labelledBy: string;
  locale: string;
  dateFormat: DateFormat;
  weekStart?: WeekStart;
  showWeekNumbers?: boolean;
}

const DAY_CLASS =
  "grid aspect-square w-full min-w-0 cursor-pointer place-items-center rounded-round border-0 bg-transparent p-0 text-sm tabular-nums text-primary hover:bg-surface-hover data-[outside=true]:text-tertiary data-[today=true]:font-semibold data-[today=true]:shadow-[inset_0_0_0_1.5px_var(--accent)] data-[selected=true]:!bg-accent data-[selected=true]:font-semibold data-[selected=true]:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:aspect-auto pointer-coarse:min-h-control-touch";

export function DatePickerCalendar({
  picker,
  range,
  value,
  labelledBy,
  locale,
  dateFormat,
  weekStart = 1,
  showWeekNumbers = true,
}: DatePickerCalendarProps) {
  const calendarRef = useRef<HTMLDivElement>(null);
  useMonthNavigationGesture(calendarRef, (direction) => picker.stepMonth(direction));
  const selected = parseDate(value);
  const today = getToday();
  const days = getMonthDays(picker.focusedDate, weekStart);

  function handleKeyDown(event: KeyboardEvent, date: Date) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      picker.selectDate(date);
      return;
    }

    const target = getDateForKey(date, event.key, event.shiftKey, weekStart);

    if (target) {
      event.preventDefault();
      picker.focusDate(target);
    }
  }

  return (
    <div
      ref={calendarRef}
      className="ds-date-picker__calendar grid text-center"
      data-week-numbers={showWeekNumbers}
      role="grid"
      aria-labelledby={labelledBy}
    >
      <div className="ds-date-picker__weekdays grid" role="row">
        {showWeekNumbers && <div role="columnheader" aria-label="ISO week" />}
        {getWeekdays(weekStart).map((weekday) => (
          <div
            key={weekday.long}
            className="grid h-7 place-items-center text-xs text-tertiary"
            role="columnheader"
            aria-label={weekday.long}
          >
            {weekday.short.slice(0, 1)}
          </div>
        ))}
      </div>

      {Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7)).map((week) => (
        <div className="ds-date-picker__week grid" role="row" key={getDateKey(week[0])}>
          {showWeekNumbers && (
            <div
              className="ds-date-picker__week-number"
              role="rowheader"
              aria-label={`ISO week ${getIsoWeek(addDays(week[0], weekStart === 0 ? 1 : 0)).week}`}
            >
              {String(getIsoWeek(addDays(week[0], weekStart === 0 ? 1 : 0)).week).padStart(2, "0")}
            </div>
          )}
          {week.map((date) => {
            const isSelected = selected ? isSameDay(date, selected) : false;
            const focused = isSameDay(date, picker.focusedDate);

            return (
              <div key={getDateKey(date)} role="gridcell" aria-selected={isSelected}>
                <button
                  type="button"
                  className={DAY_CLASS}
                  data-date={getDateKey(date)}
                  data-outside={!isSameMonth(date, picker.focusedDate)}
                  data-today={isSameDay(date, today)}
                  data-selected={isSelected}
                  data-autofocus={focused || undefined}
                  aria-label={formatFullCalendarDate(date, dateFormat, locale)}
                  aria-current={isSameDay(date, today) ? "date" : undefined}
                  disabled={!isWithinRange(date, range)}
                  tabIndex={focused ? 0 : -1}
                  onClick={() => picker.selectDate(date)}
                  onKeyDown={(event) => handleKeyDown(event, date)}
                >
                  {date.getDate()}
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
