import { useCompactLayout } from "../../../../shared/useCompactLayout";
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
import type { CalendarEvent } from "../../../events/event.types";
import { addDays } from "../../../../shared/calendarDate";
import { formatScheduledTime, getScheduledMinutes } from "../../utils/scheduledTime";

const shortRangeFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

interface CalendarToolbarHeadingProps {
  selectedDate: Date;
  periodDate: Date;
  visibleRange: CalendarVisibleRange | null;
  view: CalendarView;
  onSelectDate: (date: Date) => void;
  events: readonly CalendarEvent[];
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
  events,
}: CalendarToolbarHeadingProps) {
  const weekStart = useWeekStart();
  const { showWeekNumbers, showScheduledTime } = usePreferences().preferences;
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
  const compact = useCompactLayout();
  const displayValue =
    compact && view !== "month" && visibleRange
      ? shortRangeFormatter.formatRange(
          new Date(`${visibleRange.startDate}T00:00`),
          new Date(`${visibleRange.endDate}T00:00`),
        )
      : label;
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

  const scheduled =
    showScheduledTime && view !== "month" && visibleRange
      ? formatScheduledTime(
          getScheduledMinutes(
            events,
            calendarDateToLocalDate(visibleRange.startDate).getTime(),
            addDays(calendarDateToLocalDate(visibleRange.endDate), 1).getTime(),
          ),
        )
      : null;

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
        displayValue={displayValue}
        value={getDateKey(selectedDate)}
        onChange={(value) => onSelectDate(calendarDateToLocalDate(value))}
      />
      {view !== "month" && showWeekNumbers && (
        <span className="shrink-0 text-xs tabular-nums text-tertiary @max-[640px]:hidden">
          {weekLabel}
        </span>
      )}
      {scheduled && (
        <span className="shrink-0 text-xs font-normal tabular-nums text-tertiary @max-[760px]:hidden">
          {scheduled}
        </span>
      )}
    </h1>
  );
}
