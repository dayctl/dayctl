import type { DateFormat } from "../../shared/dateFormat";
import { formatCalendarDate } from "../../shared/dateFormat";
import type { TimeFormat } from "../../shared/formatters";
import { formatClockTime, formatEventTitle } from "../../shared/formatters";
import type { ConflictEvent } from "./account.types";

export function ConflictEventVersion({
  label,
  event,
  deleted,
  dateFormat,
  timeFormat,
}: {
  label: string;
  event: ConflictEvent | null;
  deleted: boolean;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
}) {
  const date = event?.allDay ? event.startsAt : event?.startsAt.slice(0, 10);
  let dateText = date ? formatCalendarDate(date, dateFormat) : "";
  if (date && event && !event.allDay) {
    const endDate = formatCalendarDate(event.endsAt.slice(0, 10), dateFormat);
    const startTime = formatClockTime(new Date(event.startsAt), timeFormat);
    const endTime = formatClockTime(new Date(event.endsAt), timeFormat);
    dateText += ` ${startTime}–${endDate === dateText ? "" : `${endDate} `}${endTime}`;
  } else if (date && event && event.endsAt !== event.startsAt) {
    const lastDate = new Date(`${event.endsAt}T00:00:00Z`);
    lastDate.setUTCDate(lastDate.getUTCDate() - 1);
    const formattedLastDate = formatCalendarDate(lastDate.toISOString().slice(0, 10), dateFormat);
    if (formattedLastDate !== dateText) dateText += `–${formattedLastDate}`;
  }
  return (
    <section className="min-w-0 border-t border-border pt-2" aria-label={label}>
      <h3 className="m-0 text-xs font-medium text-secondary">{label}</h3>
      <p className="m-0 mt-1 break-words">
        {deleted ? "Deleted" : formatEventTitle(event?.title ?? "")}
      </p>
      {!deleted && event && (
        <>
          <p className="m-0 mt-1 text-xs text-secondary">{dateText}</p>
          {event.location && (
            <p className="m-0 mt-1 break-words text-xs text-secondary">{event.location}</p>
          )}
          {event.description && (
            <p className="m-0 mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-words text-xs text-secondary">
              {event.description}
            </p>
          )}
        </>
      )}
    </section>
  );
}
