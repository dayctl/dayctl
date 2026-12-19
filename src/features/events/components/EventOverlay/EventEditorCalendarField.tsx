import { CalendarDays } from "lucide-react";

import { Select } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { getCalendarColorStyle } from "../../../calendars/calendarColor";
import { canMoveEventBetween } from "../../../calendars/eventMove";
import { groupCalendars } from "../../../calendars/groupCalendars";

import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorCalendarFieldProps {
  calendars: readonly Calendar[];
  value: string;
  disabled: boolean;
  movingFrom?: Calendar;
  onChange: (calendarId: string) => void;
}

export function EventEditorCalendarField({
  calendars,
  value,
  disabled,
  movingFrom,
  onChange,
}: EventEditorCalendarFieldProps) {
  const groups = groupCalendars(calendars).map((group) => ({
    label: group.label,
    options: group.calendars.map((calendar) => ({
      value: calendar.id,
      label: calendar.name,
      disabled:
        !["owner", "writer"].includes(calendar.accessLevel) ||
        (movingFrom !== undefined && !canMoveEventBetween(movingFrom, calendar)),
      indicator: (
        <span
          className="size-2.5 shrink-0 rounded-full bg-[var(--calendar-color)]"
          style={getCalendarColorStyle(calendar.color)}
          aria-hidden="true"
        />
      ),
    })),
  }));

  const options = groups.flatMap((group) => group.options);

  return (
    <EventPropertyRow icon={CalendarDays}>
      <div data-editor-field="calendar" className="min-w-0 flex-1">
        <Select
          label="Calendar"
          value={value}
          options={options}
          groups={groups}
          onChange={onChange}
          disabled={disabled}
          className="w-full"
        />
      </div>
    </EventPropertyRow>
  );
}
