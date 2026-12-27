import type { Calendar } from "../../calendars/calendar.types";
import { getCalendarLabels, isWritableCalendar } from "../../calendars/calendarLabels";
import type { CommandOption } from "../../../app/commands/command.types";
import { formatClockMinute, formatFullCalendarDate } from "../../../shared/formatters";
import { getCalendarOptions } from "./calendarAccountCommands";
import type { DateCommandContext } from "./calendarDateCommand";
import { createEventDraft } from "../../events/utils/eventForm";
import type { EventDraft } from "../../events/eventOverlay.types";
import { parseClockTime, parseDateExpression } from "../../../shared/dateExpression";
import { DEFAULT_DATE_FORMAT } from "../../../shared/dateFormat";
import type { DateFormat } from "../../../shared/dateFormat";

export interface NewEventContext {
  calendars: readonly Calendar[];
  duration: number;
  today: Date;
  format?: DateFormat;
}

const DATE_WORD = /^(?:today|tomorrow|[+-]\d+[dwmy]|\d{4}-\d{1,2}-\d{1,2})$/i;

function isDateWord(word: string, format: DateFormat): boolean {
  const separator = format.replace(/[YMD]/g, "").charAt(0);
  const numeric = /^\d{1,4}([./-])\d{1,2}(?:\1\d{0,4})?$/.exec(word);

  return (
    DATE_WORD.test(word) ||
    numeric?.[1] === "." ||
    (numeric?.[1] === separator && word.split(separator).length === 3)
  );
}

function findCalendar(
  text: string,
  calendars: readonly Calendar[],
): { ok: true; id: string } | { ok: false; message: string } {
  const labels = getCalendarLabels(calendars);
  const wanted = text.trim().toLowerCase();
  const names = (calendar: Calendar) =>
    [calendar.name, labels.get(calendar.id)!].map((name) => name.toLowerCase());
  const exact = calendars.filter((calendar) => names(calendar).includes(wanted));
  const matches = exact.length
    ? exact
    : calendars.filter((calendar) => names(calendar).some((name) => name.startsWith(wanted)));

  if (!wanted || matches.length === 0) return { ok: false, message: "No such calendar." };
  if (matches.length > 1) return { ok: false, message: "More than one calendar matches." };

  return isWritableCalendar(matches[0])
    ? { ok: true, id: matches[0].id }
    : { ok: false, message: `${matches[0].name} is read-only.` };
}

type DraftResult = { ok: true; draft: EventDraft } | { ok: false; message: string };

export function parseNewEvent(input: string, context: NewEventContext): DraftResult {
  const [text, ...calendarName] = input.split(/(?:^|\s)@/);
  const words = text.split(" ").filter(Boolean);
  const { today, format = DEFAULT_DATE_FORMAT } = context;
  let day = today;

  if (isDateWord(words[0] ?? "", format)) {
    const date = parseDateExpression(words.shift()!, { today, format });

    if (!date.ok) return date;
    day = date.date;
  }

  let start: number | null = null;
  let end: number | null = null;

  if (/^\d{1,2}:/.test(words[0] ?? "")) {
    const [from, to, ...rest] = words.shift()!.split("-");
    start = parseClockTime(from);
    end = to === undefined ? null : parseClockTime(to);

    if (start === null || rest.length || (to !== undefined && (end === null || end <= start))) {
      return { ok: false, message: "Use a time such as 18:00 or 19:00-23:00." };
    }
  }

  let calendarId: string | undefined;

  if (calendarName.length) {
    const calendar = findCalendar(calendarName.join("@"), context.calendars);

    if (!calendar.ok) return calendar;
    calendarId = calendar.id;
  }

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

export function describeDraft(
  { date, startTime, allDay }: EventDraft,
  { format, timeFormat }: DateCommandContext,
): string {
  const day = formatFullCalendarDate(date, format);
  const minute = parseClockTime(startTime);

  return allDay || minute === null
    ? `${day}, all day`
    : `${day} at ${formatClockMinute(minute, timeFormat)}`;
}

export function completeCalendar(text: string, calendars: readonly Calendar[]): CommandOption[] {
  const at = text.lastIndexOf("@");

  return at < 0
    ? []
    : getCalendarOptions(calendars.filter(isWritableCalendar)).map((option) => ({
        ...option,
        input: `${text.slice(0, at + 1)}${option.input}`,
      }));
}
