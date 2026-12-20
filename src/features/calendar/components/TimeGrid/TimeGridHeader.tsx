import { getDateKey, isSameDay } from "../../../../shared/calendarDate";
import { formatFullCalendarDate } from "../../../../shared/formatters";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { WEEKDAYS } from "../../../../shared/weekdays";

interface TimeGridHeaderProps {
  days: readonly Date[];
  now: Date;
  selectedDate: Date | null;
  onSelectDate: (date: Date) => void;
}

export function TimeGridHeader({ days, now, selectedDate, onSelectDate }: TimeGridHeaderProps) {
  const dateFormat = useDateFormat();
  return (
    <div className="time-grid__header-days">
      {days.map((date) => (
        <button
          key={getDateKey(date)}
          type="button"
          className="time-grid__day-header group flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1 border-0 bg-background px-1 py-1 text-primary hover:bg-surface-hover compact:min-h-[52px] compact:flex-col compact:gap-0 compact:p-0.5"
          data-focus-fallback
          data-today={isSameDay(date, now)}
          aria-pressed={selectedDate !== null && isSameDay(date, selectedDate)}
          aria-label={formatFullCalendarDate(date, dateFormat)}
          onClick={() => onSelectDate(date)}
        >
          <span className="text-xs text-secondary group-data-[today=true]:font-semibold group-data-[today=true]:text-primary">
            {WEEKDAYS[(date.getDay() + 6) % 7].short}
          </span>

          <span className="grid size-7 place-items-center rounded-control text-base font-medium tabular-nums group-data-[today=true]:bg-accent-subtle group-aria-pressed:!bg-accent group-aria-pressed:font-semibold group-aria-pressed:text-accent-foreground">
            {date.getDate()}
          </span>
        </button>
      ))}
    </div>
  );
}
