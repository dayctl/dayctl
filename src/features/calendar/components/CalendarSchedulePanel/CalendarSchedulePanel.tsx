import { X } from "lucide-react";
import { useState } from "react";

import { Button, IconButton } from "../../../../design-system/components";
import type { CalendarEvent } from "../../../events/event.types";
import { eventOccursOnDate } from "../../../events/utils/eventRange";
import { Timeline } from "../Timeline/Timeline";

interface CalendarSchedulePanelProps {
  selectedDate: Date;
  events: readonly CalendarEvent[];
  selectedEventId: string | null;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onClose: () => void;
  side?: boolean;
}

const SCOPES = [
  { value: "day", label: "Day" },
  { value: "upcoming", label: "Upcoming" },
] as const;

export function CalendarSchedulePanel({
  selectedDate,
  events,
  selectedEventId,
  onSelectEvent,
  onClose,
  side = false,
}: CalendarSchedulePanelProps) {
  const [scope, setScope] = useState<(typeof SCOPES)[number]["value"]>("day");
  const visible =
    scope === "day" ? events.filter((event) => eventOccursOnDate(event, selectedDate)) : events;

  return (
    <aside
      aria-label="Context"
      data-keyboard-region="context"
      className={
        side
          ? "flex w-[var(--context-panel-width,300px)] min-w-0 shrink-0 flex-col border-s border-border bg-surface-muted"
          : "flex max-h-[40%] min-h-40 shrink-0 flex-col bg-surface-muted short:max-h-none short:w-64"
      }
    >
      <div className="flex items-center gap-1 px-2" role="group" aria-label="Schedule range">
        {SCOPES.map((item) => (
          <Button
            key={item.value}
            variant="quiet"
            size="compact"
            className="aria-pressed:bg-accent-subtle"
            aria-pressed={scope === item.value}
            onClick={() => setScope(item.value)}
          >
            {item.label}
          </Button>
        ))}

        <IconButton
          icon={X}
          size="touch"
          aria-label="Close schedule"
          className="ml-auto"
          onClick={onClose}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-20">
        <Timeline
          selectedDate={selectedDate}
          events={visible}
          selectedEventId={selectedEventId}
          emptyText={scope === "day" ? "No events this day" : undefined}
          onSelectEvent={onSelectEvent}
        />
      </div>
    </aside>
  );
}
