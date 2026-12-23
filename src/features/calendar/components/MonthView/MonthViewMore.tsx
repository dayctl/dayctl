import { useRef } from "react";

import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { DropdownMenu } from "../../../../design-system/components";
import { formatEventTitle, formatFullCalendarDate } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import { formatEventRange } from "../Timeline/timelineFormat";

interface MonthViewMoreProps {
  date: Date;
  events: readonly CalendarEvent[];
  hiddenCount: number;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date) => void;
  onShowDay: () => void;
}

export function MonthViewMore({
  date,
  events,
  hiddenCount,
  onSelectDate,
  onSelectEvent,
  onShowDay,
}: MonthViewMoreProps) {
  const dateFormat = useDateFormat();
  const timeFormat = useTimeFormat();
  const moved = useRef(false);
  const day = formatFullCalendarDate(date, dateFormat);

  if (hiddenCount <= 0) {
    return (
      <span className="month-view__more-placeholder invisible block min-h-5" aria-hidden="true" />
    );
  }

  function open(action: () => void) {
    moved.current = true;
    onSelectDate(date);
    action();
  }

  return (
    <DropdownMenu
      trigger={
        <button
          type="button"
          className="min-h-5 cursor-pointer self-start rounded-control border-0 bg-transparent px-1 text-left text-xs text-secondary hover:bg-surface-hover hover:text-primary focus-visible:bg-focus-background"
          aria-label={`${hiddenCount} more events on ${day}`}
          onDoubleClick={(click) => click.stopPropagation()}
        >
          +{hiddenCount} more
        </button>
      }
      onCloseAutoFocus={(event) => {
        if (moved.current) event.preventDefault();
        moved.current = false;
      }}
      items={[
        ...events.map((event) => ({
          id: event.id,
          label: `${formatEventTitle(event.title)} · ${formatEventRange(event, timeFormat, dateFormat)}`,
          onSelect: () => open(() => onSelectEvent(event, date)),
        })),
        {
          id: "open-day",
          label: "Open day",
          separatorBefore: true,
          onSelect: () => open(onShowDay),
        },
      ]}
    />
  );
}
