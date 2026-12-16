import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { DatePicker } from "../../../../design-system/components";
import { calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import type { CalendarView } from "../../calendar.types";
import { getCalendarPeriodLabel } from "../../utils/calendarPeriod";
import { getVisibleDays } from "../../utils/calendarPeriod";
import { getIsoWeek } from "../../../../shared/isoWeek";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { CalendarVisibleRange } from "../../utils/calendarViewport";

interface CalendarToolbarHeadingProps {
  selectedDate: Date;
  periodDate: Date;
  visibleRange: CalendarVisibleRange | null;
  view: CalendarView;
  onSelectDate: (date: Date) => void;
}

const rangeFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function CalendarToolbarHeading({
  selectedDate,
  periodDate,
  visibleRange,
  view,
  onSelectDate,
}: CalendarToolbarHeadingProps) {
  const weekStart = useWeekStart();
  const { showWeekNumbers } = usePreferences().preferences;
  const dateFormat = useDateFormat();
  const label =
    view === "month" && visibleRange
      ? getCalendarPeriodLabel(visibleRange.referenceDate, "month", weekStart)
      : visibleRange
        ? rangeFormatter.formatRange(
            new Date(`${visibleRange.startDate}T00:00`),
            new Date(`${visibleRange.endDate}T00:00`),
          )
        : getCalendarPeriodLabel(periodDate, view, weekStart);
  const weeks =
    view === "month"
      ? []
      : visibleRange
        ? [new Date(`${visibleRange.startDate}T00:00`), new Date(`${visibleRange.endDate}T00:00`)]
        : getVisibleDays(periodDate, view, weekStart);
  const firstWeek = weeks.length ? getIsoWeek(weeks[0]) : null;
  const lastWeek = weeks.length ? getIsoWeek(weeks[weeks.length - 1]) : null;
  const weekLabel =
    firstWeek && lastWeek
      ? firstWeek.week === lastWeek.week && firstWeek.weekYear === lastWeek.weekYear
        ? `W${String(firstWeek.week).padStart(2, "0")}`
        : `W${String(firstWeek.week).padStart(2, "0")}–${String(lastWeek.week).padStart(2, "0")}`
      : "";

  return (
    <h1
      className="m-0 flex min-w-0 items-center gap-2 text-primary short:flex-1"
      aria-live="polite"
    >
      <DatePicker
        variant="heading"
        weekStart={weekStart}
        showWeekNumbers={showWeekNumbers}
        dateFormat={dateFormat}
        label={`${label}, go to date`}
        displayValue={label}
        value={getDateKey(selectedDate)}
        onChange={(value) => onSelectDate(calendarDateToLocalDate(value))}
      />
      {view !== "month" && showWeekNumbers && (
        <span className="shrink-0 text-xs tabular-nums text-tertiary">{weekLabel}</span>
      )}
    </h1>
  );
}
