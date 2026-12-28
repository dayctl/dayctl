import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { formatMinute } from "../../../shared/formatters";
import type { EventDraft } from "../../events/eventOverlay.types";
import { addCalendarDays } from "../../events/utils/eventDate";
import { formToEvent } from "../../events/utils/eventFormSubmission";
import type { EventFormValues } from "../../events/utils/eventForm";
import type { CalendarSelection } from "./calendarSelection";

export function selectionToDraft(selection: CalendarSelection): EventDraft {
  if (selection.kind === "all-day") {
    return {
      date: calendarDateToLocalDate(selection.startDate),
      endDate: calendarDateToLocalDate(addCalendarDays(selection.endDateExclusive, -1)),
      startTime: "09:00",
      endTime: "10:00",
      allDay: true,
    };
  }

  return {
    date: calendarDateToLocalDate(selection.start.date),
    endDate: calendarDateToLocalDate(selection.end.date),
    startTime: formatMinute(selection.start.minute),
    endTime: formatMinute(selection.end.minute),
  };
}

export const DRAFT_TITLE = "New event";

function parseMinute(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

export function selectionFromForm(values: EventFormValues): CalendarSelection | null {
  try {
    formToEvent({ ...values, title: DRAFT_TITLE, location: "", description: "" });
  } catch {
    return null;
  }

  if (values.allDay) {
    return {
      kind: "all-day",
      startDate: values.date,
      endDateExclusive: addCalendarDays(values.endDate, 1),
    };
  }

  return {
    kind: "timed",
    start: { date: values.date, minute: parseMinute(values.startTime) },
    end: { date: values.endDate, minute: parseMinute(values.endTime) },
  };
}
