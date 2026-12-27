import { memo, useMemo } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import { eventOccursOnDate, getEventStart } from "../../../events/utils/eventRange";
import { TimelineEvent } from "./TimelineEvent";
import { Button } from "../../../../design-system/components";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";

import { getTimelineState, groupTimelineEvents } from "./timelineEvents";
import { useCurrentTime } from "../../../../shared/useCurrentTime";
import { formatTimelineDay } from "./timelineFormat";

import { TimelineWindow } from "./TimelineWindow";
import { buildTimelineItems, TIMELINE_WINDOW_THRESHOLD } from "./timelineLayout";

import "./Timeline.css";

interface TimelineProps {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  selectedEventId: string | null;
  emptyText?: string;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  showHeading?: boolean;
  onShowLater?: () => void;
}

export const Timeline = memo(function Timeline({
  selectedDate,
  events,
  selectedEventId,
  emptyText = "No upcoming events",
  onSelectEvent,
  showHeading = true,
  onShowLater,
}: TimelineProps) {
  const groups = useMemo(
    () =>
      groupTimelineEvents(events, selectedDate).map((group) => ({
        ...group,
        rows: group.events.map((event) => ({
          event,
          occurrenceDate: eventOccursOnDate(event, selectedDate)
            ? selectedDate
            : getEventStart(event),
        })),
      })),
    [events, selectedDate],
  );

  const items = useMemo(() => buildTimelineItems(groups), [groups]);
  const windowed = items.length > TIMELINE_WINDOW_THRESHOLD;
  const dateFormat = useDateFormat();
  const now = useCurrentTime();

  return (
    <section
      className="timeline flex min-w-0 flex-col gap-3 px-1 py-2"
      aria-label={showHeading ? "Timeline" : undefined}
    >
      {showHeading && <h2 className="m-0 px-1 text-sm font-medium text-primary">Timeline</h2>}

      {groups.length === 0 ? (
        <p className="m-0 px-1 text-xs text-secondary">{emptyText}</p>
      ) : windowed ? (
        <TimelineWindow
          items={items}
          selectedEventId={selectedEventId}
          now={now}
          onSelectEvent={onSelectEvent}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <section className="timeline__group" key={group.key}>
              <h3 className="m-0 mb-1 px-1 text-xs font-medium text-secondary">
                {formatTimelineDay(group.date, undefined, dateFormat)}
              </h3>

              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {group.rows.map(({ event, occurrenceDate }) => (
                  <li key={event.id}>
                    <TimelineEvent
                      event={event}
                      occurrenceDate={occurrenceDate}
                      selected={event.id === selectedEventId}
                      state={getTimelineState(event, now)}
                      onSelect={onSelectEvent}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {onShowLater && (
        <Button variant="neutral" onClick={onShowLater}>
          Show later occurrences
        </Button>
      )}
    </section>
  );
});
