import { formatEventTitle } from "../../shared/formatters";
import { getCalendarColorStyle } from "../calendars/calendarColor";
import type { CalendarEvent } from "../events/event.types";
import type { AgendaSection } from "./agendaSections";
import { describeEventCountdown, describeEventTime, getEventProgress } from "./agendaText";
import type { AgendaTextOptions } from "./agendaText";

interface AgendaEventProps {
  event: CalendarEvent;
  section: AgendaSection;
  color: string | undefined;
  options: AgendaTextOptions;
  onOpen: (event: CalendarEvent) => void;
}

export function AgendaEvent({ event, section, color, options, onOpen }: AgendaEventProps) {
  const title = formatEventTitle(event.title);
  const countdown = describeEventCountdown(event, section, options.now);

  return (
    <button
      type="button"
      className="agenda__event"
      data-kind={section.kind}
      style={getCalendarColorStyle(color)}
      title={title}
      onClick={() => onOpen(event)}
    >
      <span className="agenda__title">{title}</span>{" "}
      <span className="agenda__time">{describeEventTime(event, section, options)}</span>{" "}
      {countdown && <span className="agenda__countdown">{countdown}</span>}
      {section.kind === "now" && (
        <span className="agenda__progress" aria-hidden="true">
          <span style={{ width: `${getEventProgress(event, options.now) * 100}%` }} />
        </span>
      )}
    </button>
  );
}
