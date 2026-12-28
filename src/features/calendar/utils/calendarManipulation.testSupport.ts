import type { CalendarEvent } from "../../events/event.types";
import { localDateTimeToIso } from "../../events/utils/eventDate";

export const timed: CalendarEvent = {
  id: "timed",
  title: "Review",
  startsAt: localDateTimeToIso("2026-12-31", "23:00"),
  endsAt: localDateTimeToIso("2027-01-01", "00:30"),
};

export const allDay: CalendarEvent = {
  id: "all",
  title: "Trip",
  allDay: true,
  startsAt: "2028-02-28",
  endsAt: "2028-03-01",
};
