import type { Calendar } from "../../calendars/calendar.types";
import { createEventDraft } from "../../events/utils/eventForm";
import type { EventDraft } from "../../events/eventOverlay.types";
import { addDays, calendarDateToLocalDate, isCalendarDate } from "../../../shared/calendarDate";

export interface CommandLineContext {
  calendars: readonly Calendar[];
  duration: number;
  today: Date;
}

export function isWritableCalendar(calendar: Calendar) {
  return calendar.accessLevel === "owner" || calendar.accessLevel === "writer";
}

export function parseDateArgument(value: string, today: Date): Date | null {
  const word = value.toLowerCase();

  if (word === "today") return today;
  if (word === "tomorrow") return addDays(today, 1);

  const dotted = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(value);
  const key = dotted
    ? `${dotted[3] ?? today.getFullYear()}-${dotted[2].padStart(2, "0")}-${dotted[1].padStart(2, "0")}`
    : value;

  return isCalendarDate(key) ? calendarDateToLocalDate(key) : null;
}

function parseClock(value: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value);

  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

type DraftResult = { ok: true; draft: EventDraft } | { ok: false; message: string };

export function parseNewEvent(args: readonly string[], context: CommandLineContext): DraftResult {
  const [text, ...calendarName] = args.join(" ").split(/(?:^|\s)@/);
  const words = text.split(" ").filter(Boolean);
  const date = words[0] ? parseDateArgument(words[0], context.today) : null;

  if (date) words.shift();
  else if (/^\d{1,2}\.\d/.test(words[0] ?? "")) {
    return { ok: false, message: `${words[0]} is not a real date.` };
  }

  let start: number | null = null;
  let end: number | null = null;

  if (/^\d{1,2}:/.test(words[0] ?? "")) {
    const [from, to, ...rest] = words.shift()!.split("-");
    start = parseClock(from);
    end = to === undefined ? null : parseClock(to);

    if (start === null || rest.length || (to !== undefined && (end === null || end <= start))) {
      return { ok: false, message: "Use a time such as 18:00 or 19:00-23:00." };
    }
  }

  let calendarId: string | undefined;

  if (calendarName.length) {
    const wanted = calendarName.join("@").trim().toLowerCase();
    const named = context.calendars.filter(({ name }) => name.toLowerCase() === wanted);
    const matches = named.length
      ? named
      : context.calendars.filter(({ name }) => name.toLowerCase().startsWith(wanted));

    if (!wanted || matches.length === 0) return { ok: false, message: "No such calendar." };
    if (matches.length > 1) return { ok: false, message: "More than one calendar matches." };
    if (!isWritableCalendar(matches[0])) {
      return { ok: false, message: `${matches[0].name} is read-only.` };
    }

    calendarId = matches[0].id;
  }

  const day = date ?? context.today;
  const draft = createEventDraft(day, start ?? undefined, context.duration);

  return {
    ok: true,
    draft: {
      ...draft,
      ...(start === null && { allDay: true, endDate: draft.date }),
      ...(end !== null && {
        endDate: draft.date,
        endTime: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`,
      }),
      ...(calendarId && { calendarId }),
      title: words.join(" "),
    },
  };
}
