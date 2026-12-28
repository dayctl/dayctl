import { AlignLeft, Bell, CalendarDays, MapPin, RefreshCw, Repeat, X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { handlePrimaryAction, IconButton } from "../../../../design-system/components";
import type { CalendarEvent, MutationScope } from "../../event.types";
import { describeSync } from "../../utils/syncState";
import { describeOccurrence } from "../../utils/occurrenceDescription";
import { isProviderSource, scopeRestrictions } from "../../utils/seriesCapabilities";
import type { Calendar } from "../../../calendars/calendar.types";
import type { InvitationRepository } from "../../repositories/eventRepository";
import { EventDetailsInvitation } from "./EventDetailsInvitation";
import { EventDetailsActions } from "./EventDetailsActions";
import { EventDetailsText } from "./EventDetailsText";
import { EventDetailsTime } from "./EventDetailsTime";
import { PROVIDER_TEXT } from "../../../calendars/calendarProviders";
import { getCalendarColorStyle } from "../../../calendars/calendarColor";
import { formatEventTitle } from "../../../../shared/formatters";
import { formatReminder } from "../../../../shared/reminders";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { describeReminderSource } from "../../utils/reminderSource";

interface EventDetailsProps {
  event: CalendarEvent;
  calendars: readonly Calendar[];
  invitations?: InvitationRepository;
  confirmDelete: boolean;
  busyRef: RefObject<boolean>;
  onEdit: () => void;
  onClose: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onDelete: (scope: MutationScope) => Promise<void>;
}

export function EventDetails({
  event,
  calendars,
  invitations,
  onClose,
  ...actions
}: EventDetailsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { timeFormat } = usePreferences().preferences;
  const calendar = calendars.find((item) => item.id === event.calendarId);
  const reminderSource = describeReminderSource(calendar?.source, event.remindersSynced ?? false);
  const readOnly = !calendar || !["owner", "writer"].includes(calendar.accessLevel);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || element.contains(document.activeElement)) {
      return;
    }

    element.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={ref}
      className="flex min-h-0 min-w-0 flex-col outline-none"
      tabIndex={-1}
      onKeyDownCapture={actions.confirmDelete && !readOnly ? handlePrimaryAction : undefined}
    >
      <div className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain px-3 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="size-2 shrink-0 rounded-round bg-[var(--calendar-color)]"
            style={getCalendarColorStyle(calendar?.color)}
            aria-hidden="true"
          />

          <h2 className="m-0 min-w-0 flex-1 break-words text-base font-semibold leading-tight">
            {formatEventTitle(event.title)}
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

        {event.reminders && event.reminders.length > 0 && (
          <EventDetailsText
            icon={Bell}
            label="Reminders"
            text={[
              event.reminders
                .map((minutes) => formatReminder(minutes, event.allDay ?? false, timeFormat))
                .join(", "),
              reminderSource,
            ]
              .filter(Boolean)
              .join("\n")}
          />
        )}

        {event.syncState && (
          <EventDetailsText
            icon={RefreshCw}
            label="Sync"
            text={describeSync(event.syncState, calendars, event.movingTo)}
          />
        )}

        {event.location && (
          <EventDetailsText icon={MapPin} label="Location" text={event.location} />
        )}

        {invitations && calendar && calendar.source !== "local" && (
          <EventDetailsInvitation event={event} source={calendar.source} repository={invitations} />
        )}

        {event.description && (
          <EventDetailsText icon={AlignLeft} label="Description" text={event.description} />
        )}
      </div>

      <EventDetailsActions
        {...actions}
        title={formatEventTitle(event.title)}
        repeating={event.occurrence !== undefined}
        unavailableScopes={scopeRestrictions(event.occurrence, isProviderSource(calendar?.source))}
        readOnly={readOnly}
        lockedNotice={
          event.readOnly && calendar && calendar.source !== "local"
            ? PROVIDER_TEXT[calendar.source].lockedEvent
            : undefined
        }
      />
    </div>
  );
}
