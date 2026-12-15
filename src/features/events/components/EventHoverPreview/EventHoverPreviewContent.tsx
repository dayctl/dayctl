import { AlignLeft, MapPin, Repeat } from "lucide-react";

import type { CalendarEvent } from "../../event.types";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { describeOccurrence } from "../../utils/occurrenceDescription";
import { EventDetailsTime } from "../EventOverlay/EventDetailsTime";
import { EventDetailsText } from "../EventOverlay/EventDetailsText";
import { formatEventTitle } from "../../../../shared/formatters";

interface EventHoverPreviewContentProps {
  event: CalendarEvent;
  calendarName?: string;
}

export function EventHoverPreviewContent({ event, calendarName }: EventHoverPreviewContentProps) {
  const calendarColorStyle = useCalendarColorStyle(event.calendarId);

  return (
    <div className="flex min-w-0 flex-col gap-3 p-3 text-sm">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-start gap-2">
          <span
            className="mt-1.5 size-2 shrink-0 rounded-round bg-[var(--calendar-color)]"
            style={calendarColorStyle}
            aria-hidden="true"
          />

          <h2 className="m-0 min-w-0 whitespace-pre-wrap break-words text-base font-semibold leading-tight [overflow-wrap:anywhere]">
            {formatEventTitle(event.title)}
          </h2>
        </div>

        {calendarName && (
          <span className="break-words pl-4 text-xs text-secondary">{calendarName}</span>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <EventDetailsTime event={event} />

        {event.occurrence && (
          <EventDetailsText
            icon={Repeat}
            label="Repeats"
            text={describeOccurrence(event.occurrence)}
          />
        )}

        {event.location && (
          <EventDetailsText icon={MapPin} label="Location" text={event.location} />
        )}
      </div>

      {event.description && (
        <div className="min-w-0 border-t border-border pt-3 [overflow-wrap:anywhere]">
          <EventDetailsText icon={AlignLeft} label="Description" text={event.description} />
        </div>
      )}
    </div>
  );
}
