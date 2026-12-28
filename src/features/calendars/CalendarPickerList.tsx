import { Check } from "lucide-react";

import type { Calendar } from "./calendar.types";
import { getCalendarColorStyle } from "./calendarColor";
import type { groupCalendars } from "./groupCalendars";

interface CalendarPickerListProps {
  groups: ReturnType<typeof groupCalendars>;
  value: string;
  activeId?: string;
  optionId: (calendarId: string) => string;
  isDisabled: (calendar: Calendar) => boolean;
  onActivate: (calendarId: string) => void;
  onChoose: (calendar: Calendar) => void;
}

export function CalendarPickerDot({ color }: { color: string }) {
  return (
    <span
      className="size-2.5 shrink-0 rounded-full bg-[var(--calendar-color)]"
      style={getCalendarColorStyle(color)}
      aria-hidden="true"
    />
  );
}

export function CalendarPickerList({
  groups,
  value,
  activeId,
  optionId,
  isDisabled,
  onActivate,
  onChoose,
}: CalendarPickerListProps) {
  return (
    <>
      {groups.map((group) => (
        <div key={group.id} role="group" aria-label={group.label}>
          <div
            aria-hidden="true"
            className="flex min-w-0 gap-1.5 px-2 pt-1.5 pb-1 text-xs text-secondary"
          >
            <span className="shrink-0 font-medium">{group.provider}</span>
            {group.account && <span className="min-w-0 truncate">{group.account}</span>}
          </div>
          {group.calendars.map((calendar) => (
            <div
              key={calendar.id}
              id={optionId(calendar.id)}
              role="option"
              aria-selected={calendar.id === value}
              aria-disabled={isDisabled(calendar) || undefined}
              data-disabled={isDisabled(calendar) || undefined}
              data-highlighted={calendar.id === activeId || undefined}
              className="ds-menu-item"
              onPointerMove={() => {
                if (!isDisabled(calendar)) onActivate(calendar.id);
              }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onChoose(calendar)}
            >
              <CalendarPickerDot color={calendar.color} />
              <span className="min-w-0 flex-1 truncate">{calendar.name}</span>
              {calendar.id === value && (
                <Check className="size-icon-sm shrink-0" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
      ))}
      {groups.length === 0 && (
        <p role="status" className="m-0 px-2 py-3 text-center text-sm text-secondary">
          No calendars found
        </p>
      )}
    </>
  );
}
