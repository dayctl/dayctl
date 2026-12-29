import { Clock, X } from "lucide-react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import {
  DatePicker,
  IconButton,
  PropertyRow,
  TimePicker,
} from "../../../../design-system/components";
import { getDateKey } from "../../../../shared/calendarDate";
import { formatMinute } from "../../../../shared/formatters";
import type { TaskTimeBlock } from "../../task.types";
import { formatShortDay } from "../../utils/taskDates";
import { INSPECTOR_ROW } from "./inspectorRow";

interface TaskBlockRowProps {
  block: TaskTimeBlock;
  today: string;
  onChange: (block: TaskTimeBlock, date: string, start: number, end: number) => void;
  onRemove: (id: string) => void;
}

function minuteOf(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function parseMinute(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

export function TaskBlockRow({ block, today, onChange, onRemove }: TaskBlockRowProps) {
  const { dateFormat, timeFormat } = usePreferences().preferences;
  const weekStart = useWeekStart();
  const startsAt = new Date(block.startsAt);
  const date = getDateKey(startsAt);
  const start = minuteOf(startsAt);
  const end = minuteOf(new Date(block.endsAt));

  return (
    <PropertyRow {...INSPECTOR_ROW} icon={Clock} label="Time block">
      <div className="task-inspector__control">
        <DatePicker
          value={date}
          label="Time block date"
          displayValue={formatShortDay(date, today)}
          dateFormat={dateFormat}
          weekStart={weekStart}
          onChange={(next) => onChange(block, next, start, end)}
        />
      </div>
      <TimePicker
        value={formatMinute(start)}
        label="Start time"
        format={timeFormat}
        className="task-inspector__time"
        onChange={(time) => {
          const next = parseMinute(time);
          onChange(block, date, next, (next + end - start + 1440) % 1440);
        }}
      />
      <TimePicker
        value={formatMinute(end)}
        label="End time"
        format={timeFormat}
        className="task-inspector__time"
        onChange={(time) => onChange(block, date, start, parseMinute(time))}
      />
      <IconButton
        icon={X}
        size="compact"
        aria-label="Remove time block"
        onClick={() => onRemove(block.id)}
      />
    </PropertyRow>
  );
}
