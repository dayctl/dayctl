import { Button } from "../../../../design-system/components";
import { calendarDateToLocalDate, isSameDay } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { formatClockMinute, formatClockTime } from "../../../../shared/formatters";
import { formatLocalDate } from "../../../../shared/dateFormat";
import type { TimeFormat } from "../../../../shared/formatters";
import { addCalendarDays } from "../../../events/utils/eventDate";
import type { CalendarManipulationState } from "../../hooks/useCalendarManipulation";
import type { RescheduleNotice } from "../../hooks/useEventReschedule";
import type { CalendarSelection } from "../../utils/calendarSelection";

interface CalendarManipulationFeedbackProps {
  manipulation: CalendarManipulationState | null;
  notice: RescheduleNotice | null;
  onUndo: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}

function describeAllDay(
  first: Date,
  last: Date,
  dateFormat: ReturnType<typeof useDateFormat>,
): string {
  const range =
    first < last
      ? `${formatLocalDate(first, dateFormat)} – ${formatLocalDate(last, dateFormat)}`
      : formatLocalDate(first, dateFormat);

  return `${range} · All day`;
}

function describeTimed(
  start: Date,
  end: Date,
  format: TimeFormat,
  dateFormat: ReturnType<typeof useDateFormat>,
): string {
  const first = `${formatLocalDate(start, dateFormat)}, ${formatClockTime(start, format)}`;

  return isSameDay(start, end)
    ? `${formatLocalDate(start, dateFormat)}, ${formatClockTime(start, format)} – ${formatClockTime(end, format)}`
    : `${first} – ${formatLocalDate(end, dateFormat)}, ${formatClockTime(end, format)}`;
}

function describeSelection(
  selection: CalendarSelection,
  format: TimeFormat,
  dateFormat: ReturnType<typeof useDateFormat>,
): string {
  if (selection.kind === "all-day") {
    return describeAllDay(
      calendarDateToLocalDate(selection.startDate),
      calendarDateToLocalDate(addCalendarDays(selection.endDateExclusive, -1)),
      dateFormat,
    );
  }

  const { start, end } = selection;
  const times = `${formatClockMinute(start.minute, format)} – ${formatClockMinute(end.minute, format)}`;

  if (start.date === end.date) {
    return times;
  }

  return `${formatLocalDate(calendarDateToLocalDate(start.date), dateFormat)}, ${formatClockMinute(start.minute, format)} – ${formatLocalDate(calendarDateToLocalDate(end.date), dateFormat)}, ${formatClockMinute(end.minute, format)}`;
}

function describe(
  { preview, selection, invalid }: CalendarManipulationState,
  format: TimeFormat,
  dateFormat: ReturnType<typeof useDateFormat>,
): string {
  if (invalid) {
    return "Can’t drop here";
  }

  if (selection) {
    return describeSelection(selection, format, dateFormat);
  }

  if (!preview) {
    return "";
  }

  if (preview.allDay) {
    return describeAllDay(
      calendarDateToLocalDate(preview.startsAt),
      calendarDateToLocalDate(addCalendarDays(preview.endsAt, -1)),
      dateFormat,
    );
  }

  return describeTimed(new Date(preview.startsAt), new Date(preview.endsAt), format, dateFormat);
}

export function CalendarManipulationFeedback({
  manipulation,
  notice,
  onUndo,
  onRetry,
  onDismiss,
}: CalendarManipulationFeedbackProps) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();

  if (manipulation ? manipulation.moving : !notice) {
    return null;
  }

  return (
    <div
      className={`ds-popover absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-6rem)] items-center gap-2 px-3 py-1 text-sm ${manipulation ? "pointer-events-none" : ""}`}
      role={manipulation ? undefined : notice?.failed ? "alert" : "status"}
      aria-hidden={manipulation ? true : undefined}
    >
      <span className="min-w-0">
        {manipulation ? describe(manipulation, timeFormat, dateFormat) : notice?.message}
      </span>
      {!manipulation && notice?.undo && (
        <Button size="compact" variant="neutral" onClick={onUndo}>
          Undo
        </Button>
      )}
      {!manipulation && notice?.retry && (
        <Button size="compact" variant="neutral" onClick={onRetry}>
          Try again
        </Button>
      )}
      {!manipulation && (
        <Button size="compact" variant="quiet" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </div>
  );
}
