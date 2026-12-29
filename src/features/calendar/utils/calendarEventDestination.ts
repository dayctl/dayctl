import { getDateKey } from "../../../shared/calendarDate";
import type { DateDestination } from "../../../shared/dateExpression";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { calendarDaysBetween } from "../../events/utils/eventDate";
import { moveEventByDays, moveTimedEvent } from "../../events/utils/eventMove";
import { getEventStart } from "../../events/utils/eventRange";
import { DUE_DATE_TIME_MESSAGE } from "../../tasks/utils/taskDates";

export function rescheduleEvent(
  event: CalendarEvent,
  { date, minute }: DateDestination,
): { ok: true; event: CreateEventInput } | { ok: false; message: string } {
  if (event.allDay && minute !== undefined) {
    return {
      ok: false,
      message: event.task ? DUE_DATE_TIME_MESSAGE : "An all-day event has no start time.",
    };
  }

  try {
    const target = getDateKey(date);

    return {
      ok: true,
      event:
        minute === undefined
          ? moveEventByDays(event, calendarDaysBetween(getDateKey(getEventStart(event)), target))
          : moveTimedEvent(event, target, minute),
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Unable to move there." };
  }
}
