import { AlignLeft, CalendarDays, MapPin, Repeat, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { IconButton } from "../../../../design-system/components";
import type { CalendarEvent, MutationScope, RecurringOccurrence } from "../../event.types";
import { describeRecurrence } from "../../utils/recurrenceDescription";
import type { Calendar } from "../../../calendars/calendar.types";
import { EventDetailsActions } from "./EventDetailsActions";
import { EventDetailsText } from "./EventDetailsText";
import { EventDetailsTime } from "./EventDetailsTime";
import { getCalendarColorStyle } from "../../../calendars/calendarColor";

interface EventDetailsProps {
  event: CalendarEvent;
  calendars: readonly Calendar[];
  confirmDelete: boolean;
  busyRef: RefObject<boolean>;
  onEdit: () => void;
  onClose: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onDelete: (scope: MutationScope) => Promise<void>;
}

function describeOccurrence({ modified, originalStart, recurrence }: RecurringOccurrence): string {
  const day = originalStart.slice(0, 8).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
  const description = recurrence && describeRecurrence(recurrence, day);

  if (!description) return modified ? "Repeating event, changed occurrence" : "Repeating event";

  return modified ? `${description}. Changed occurrence` : description;
}

export function EventDetails({ event, calendars, onClose, ...actions }: EventDetailsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const calendar = calendars.find((item) => item.id === event.calendarId);
  const readOnly = !calendar || !["owner", "writer"].includes(calendar.accessLevel);

  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={ref} className="flex min-h-0 min-w-0 flex-col outline-none" tabIndex={-1}>
      <div className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain px-3 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="size-2 shrink-0 rounded-round bg-[var(--calendar-color)]"
            style={getCalendarColorStyle(calendar?.color)}
            aria-hidden="true"
          />

          <h2 className="m-0 min-w-0 flex-1 break-words text-base font-semibold leading-tight">
            {event.title}
          </h2>

          <div className="flex shrink-0 items-center gap-1">
            {!actions.confirmDelete && (
              <kbd
                className="font-mono text-xs font-normal text-tertiary pointer-coarse:hidden"
                aria-hidden="true"
              >
                Esc
              </kbd>
            )}

            <IconButton
              icon={X}
              size="compact"
              aria-label="Close event details"
              aria-keyshortcuts={actions.confirmDelete ? undefined : "Escape"}
              onClick={onClose}
            />
          </div>
        </div>

        <EventDetailsTime event={event} />
        {calendar && <EventDetailsText icon={CalendarDays} label="Calendar" text={calendar.name} />}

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

        {event.description && (
          <EventDetailsText icon={AlignLeft} label="Description" text={event.description} />
        )}
      </div>

      <EventDetailsActions
        {...actions}
        title={event.title}
        repeating={event.occurrence !== undefined}
        readOnly={readOnly}
      />
    </div>
  );
}
