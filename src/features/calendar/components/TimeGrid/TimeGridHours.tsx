import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockMinute } from "../../../../shared/formatters";

interface TimeGridHoursProps {
  startHour: number;
  hourCount: number;
}

export function TimeGridHours({ startHour, hourCount }: TimeGridHoursProps) {
  const timeFormat = useTimeFormat();

  return (
    <div aria-hidden="true">
      {Array.from({ length: hourCount }, (_, index) => startHour + index).map((hour) => (
        <div
          key={hour}
          className="time-grid__hour h-[var(--time-grid-hour-height)] select-none px-2 text-right tabular-nums text-tertiary"
        >
          <span className="time-grid__hour-label">{formatClockMinute(hour * 60, timeFormat)}</span>
        </div>
      ))}
    </div>
  );
}
