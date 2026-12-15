import { memo } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

import {
  getDateKey,
  getToday,
  isSameDay,
  isSameMonth,
  isWeekend,
} from "../../../../shared/calendarDate";
import { formatFullCalendarDate } from "../../../../shared/formatters";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import type { CalendarEvent } from "../../../events/event.types";
import type { CalendarSelection } from "../../utils/calendarSelection";

interface MonthViewDayProps {
  date: Date;
  selected: boolean;
  displayMonth: Date;
  events: readonly CalendarEvent[];
  hiddenCount: number;
  style?: CSSProperties;
  selectedEventId: string | null;
  selection: CalendarSelection | null;
  cursorEnabled: boolean;
  weekNumber?: number;
  onSelectDate: (date: Date) => void;
  onCreateEvent: (date: Date) => void;
  onShowMore: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: Date) => void;
}

function MonthViewDayContent({
  date,
  selected,
  displayMonth,
  events,
  hiddenCount,
  style,
  cursorEnabled,
  weekNumber,
  onSelectDate,
  onCreateEvent,
  onShowMore,
  onKeyDown,
}: MonthViewDayProps) {
  const dateFormat = useDateFormat();
  const today = isSameDay(date, getToday());
  const outside = !isSameMonth(date, displayMonth);
  const key = getDateKey(date);
  const remaining = hiddenCount;

  return (
    <div
      className="month-view__day relative flex min-h-0 min-w-0 flex-col items-stretch gap-1 overflow-hidden border-b border-border bg-background p-[var(--month-cell-padding)] text-primary data-[weekend=true]:bg-surface-muted data-[outside=true]:text-tertiary"
      style={style}
      data-selected={selected}
      data-cursor={selected && cursorEnabled}
      data-today={today}
      data-outside={outside}
      data-weekend={isWeekend(date)}
      data-week-first={style?.gridColumn === 1}
      data-gesture="day"
      data-date={key}
      onDoubleClick={() => onCreateEvent(date)}
    >
      <button
        type="button"
        className="month-view__date-button group flex min-h-6 shrink-0 cursor-pointer items-center rounded-control border-0 bg-transparent p-0 text-left text-primary focus-visible:z-10 focus-visible:bg-focus-background"
        aria-label={`${formatFullCalendarDate(date, dateFormat)}, ${events.length} events`}
        aria-pressed={selected}
        aria-current={today ? "date" : undefined}
        data-focus-fallback
        data-today={today}
        data-outside={outside}
        data-gesture-pass
        tabIndex={selected ? 0 : -1}
        onClick={() => onSelectDate(date)}
        onDoubleClick={(click) => {
          click.stopPropagation();
          onCreateEvent(date);
        }}
        onKeyDown={(key) => onKeyDown(key, date)}
      >
        <span className="inline-flex size-[26px] items-center justify-center rounded-control text-sm tabular-nums group-data-[outside=true]:text-tertiary group-data-[today=true]:bg-accent-subtle group-data-[today=true]:font-semibold group-aria-pressed:!bg-accent group-aria-pressed:font-semibold group-aria-pressed:text-accent-foreground">
          {date.getDate()}
        </span>
      </button>

      {weekNumber !== undefined && (
        <span className="month-view__week-number" aria-label={`ISO week ${weekNumber}`}>
          W{String(weekNumber).padStart(2, "0")}
        </span>
      )}

      <div className="month-view__more-row">
        {remaining > 0 && (
          <button
            type="button"
            className="min-h-5 cursor-pointer self-start rounded-control border-0 bg-transparent px-1 text-left text-xs text-secondary hover:bg-surface-hover hover:text-primary focus-visible:bg-focus-background"
            aria-label={`${remaining} more events on ${formatFullCalendarDate(date, dateFormat)}`}
            onDoubleClick={(click) => click.stopPropagation()}
            onClick={() => {
              onSelectDate(date);
              onShowMore();
            }}
          >
            +{remaining} more
          </button>
        )}
      </div>
    </div>
  );
}
export const MonthViewDay = memo(MonthViewDayContent);
