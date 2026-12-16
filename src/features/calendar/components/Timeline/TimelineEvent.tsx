import type { CalendarEvent } from "../../../events/event.types";

import { memo } from "react";
import { getDateKey } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { SYNC_STATE_LABELS, syncStateSuffix } from "../../../events/utils/syncState";
import { EventRepeatIcon } from "../../../events/components/EventRepeatIcon/EventRepeatIcon";
import { formatEventRange } from "./timelineFormat";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { formatEventTitle } from "../../../../shared/formatters";

interface TimelineEventProps {
  event: CalendarEvent;
  occurrenceDate: Date;
  selected: boolean;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export const TimelineEvent = memo(function TimelineEvent({
  event,
  occurrenceDate,
  selected,
  onSelect,
}: TimelineEventProps) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const calendarColorStyle = useCalendarColorStyle(event.calendarId);
  const title = formatEventTitle(event.title);

  return (
    <button
      type="button"
      className="flex min-h-control-regular w-full min-w-0 cursor-pointer items-start gap-2 rounded-control border-0 bg-transparent px-2 py-1.5 text-left text-primary hover:bg-surface-hover focus-visible:bg-focus-background data-[selected=true]:bg-accent-subtle compact:min-h-control-touch pointer-coarse:min-h-control-touch"
      data-selected={selected}
      data-timeline-event={event.id}
      data-date={getDateKey(occurrenceDate)}
      aria-label={event.occurrence ? `${title}, repeats${syncStateSuffix(event)}` : undefined}
      aria-pressed={selected}
      onClick={() => onSelect(event, occurrenceDate)}
      onDoubleClick={() => onSelect(event, occurrenceDate, true)}
    >
      <span
        className="mt-1.5 size-[6px] shrink-0 rounded-round bg-[var(--calendar-color)]"
        style={calendarColorStyle}
        aria-hidden="true"
      />

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium leading-tight" title={title}>
          {title}
        </span>

        <span className="truncate text-xs tabular-nums text-secondary">
          {formatEventRange(event, timeFormat, dateFormat)}
          {event.syncState && ` · ${SYNC_STATE_LABELS[event.syncState]}`}
          {event.occurrence && <EventRepeatIcon className="ml-1 inline-block align-[-2px]" />}
        </span>
      </span>
    </button>
  );
});
