import { addDays, calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockTime, formatEventTitle } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import { getEventEnd, getEventStart } from "../../../events/utils/eventRange";
import { addCalendarDays, calendarDaysBetween } from "../../../events/utils/eventDate";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { syncStateSuffix } from "../../../events/utils/syncState";
import { EventRepeatIcon } from "../../../events/components/EventRepeatIcon/EventRepeatIcon";
import { describeTaskItem, EventTaskMark } from "../EventTaskMark/EventTaskMark";
import { EventHint } from "../EventHint/EventHint";
import { useEventPreview } from "../../context/eventPreviewContext";

interface MonthViewEventProps {
  event: CalendarEvent;
  date: Date;
  rangeStart: string;
  rangeEnd: string;
  lane: number;
  startColumn: number;
  endColumn: number;
  past: boolean;
  selected: boolean;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export function MonthViewEvent({
  event,
  date,
  rangeStart,
  rangeEnd,
  lane,
  startColumn,
  endColumn,
  past,
  selected,
  onSelect,
}: MonthViewEventProps) {
  const timeFormat = useTimeFormat();
  const key = getDateKey(date);
  const startKey = getDateKey(getEventStart(event));
  const end = getEventEnd(event);
  const endsAtMidnight =
    end.getHours() === 0 &&
    end.getMinutes() === 0 &&
    end.getSeconds() === 0 &&
    end.getMilliseconds() === 0;
  const endKey = getDateKey(event.allDay || endsAtMidnight ? addDays(end, -1) : end);
  const calendarColorStyle = useCalendarColorStyle(event.calendarId);
  const preview = useEventPreview();

  const continues = startKey < key;
  const time = event.allDay ? null : formatClockTime(new Date(event.startsAt), timeFormat);
  const dateAt = (clientX: number, bounds: DOMRect) => {
    const span = calendarDaysBetween(rangeStart, rangeEnd) + 1;
    const column = bounds?.width
      ? Math.max(0, Math.min(span - 1, Math.floor(((clientX - bounds.left) / bounds.width) * span)))
      : 0;

    return calendarDateToLocalDate(addCalendarDays(rangeStart, column));
  };

  return (
    <button
      type="button"
      className="month-view__event ds-event relative flex min-w-0 cursor-pointer items-center gap-[5px] overflow-hidden px-[5px] py-[3px] text-left text-xs leading-tight"
      data-event-id={event.id}
      data-gesture="event"
      data-date={key}
      data-range-start={rangeStart}
      data-range-end={rangeEnd}
      data-event-start-date={startKey}
      data-event-end-date={event.allDay ? getDateKey(end) : endKey}
      data-event-last-date={endKey}
      data-first={rangeStart === startKey}
      data-last={rangeEnd === endKey || (!event.allDay && endKey < rangeEnd)}
      data-draggable={!event.readOnly}
      data-selected={selected}
      data-past={past || undefined}
      data-sync-state={event.syncState}
      data-task={event.task ? (event.allDay ? "due" : "block") : undefined}
      data-task-completed={event.task?.completed || undefined}
      aria-pressed={selected}
      aria-label={`${continues ? "Continues, " : ""}${time ?? "All day"} ${formatEventTitle(event.title)}${describeTaskItem(event)}${event.occurrence ? ", repeats" : ""}${syncStateSuffix(event)}`}
      onPointerEnter={(pointer) => preview?.request({ event, anchor: pointer.currentTarget })}
      onPointerLeave={() => preview?.leave()}
      onFocus={(focus) => {
        preview?.request({ event, anchor: focus.currentTarget }, "focus");
      }}
      onBlur={() => preview?.dismiss()}
      onPointerDown={() => preview?.dismiss()}
      onClick={(click) => {
        click.stopPropagation();
        onSelect(event, dateAt(click.clientX, click.currentTarget.getBoundingClientRect()));
      }}
      onDoubleClick={(click) => {
        click.stopPropagation();
        onSelect(event, dateAt(click.clientX, click.currentTarget.getBoundingClientRect()), true);
      }}
      style={{
        ...calendarColorStyle,
        gridColumn: `${startColumn + 1} / ${endColumn + 1}`,
        gridRow: lane + 1,
      }}
    >
      {continues && (
        <span className="month-view__meta shrink-0" aria-hidden="true">
          ↳
        </span>
      )}
      <EventTaskMark event={event} />
      {time && startKey === key && (
        <span className="month-view__meta shrink-0 tabular-nums">{time}</span>
      )}
      <span className="month-view__title min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium">
        {formatEventTitle(event.title)}
      </span>
      {event.occurrence && <EventRepeatIcon className="shrink-0 compact:hidden" />}

      <EventHint eventId={event.id} date={key} />
    </button>
  );
}
