import { CalendarDays } from "lucide-react";
import { PropertyRow } from "../../../../design-system/components";

import { CalendarPicker } from "../../../calendars/CalendarPicker";
import type { Calendar } from "../../../calendars/calendar.types";
import { isWritableCalendar } from "../../../calendars/calendarLabels";
import { canMoveEventBetween } from "../../../calendars/eventMove";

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
  const choices = calendars.filter(
    (calendar) => isWritableCalendar(calendar) || calendar.id === value,
  );

  return (
    <PropertyRow icon={CalendarDays}>
      <div data-editor-field="calendar" className="min-w-0 flex-1">
        <CalendarPicker
          label="Calendar"
          value={value}
          calendars={choices}
          isDisabled={(calendar) =>
            movingFrom !== undefined && !canMoveEventBetween(movingFrom, calendar)
          }
          onChange={onChange}
          disabled={disabled}
          className="w-full"
        />
      </div>
    </PropertyRow>
  );
}
