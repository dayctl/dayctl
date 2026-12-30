import { expect, it } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { rescheduleEvent } from "./calendarEventDestination";

const allDay: CalendarEvent = {
  id: "holiday",
  title: "Holiday",
  allDay: true,
  startsAt: "2026-12-09",
  endsAt: "2026-12-10",
};
const due: CalendarEvent = {
  ...allDay,
  id: "task-due:11111111-1111-4111-8111-111111111111",
  task: { id: "11111111-1111-4111-8111-111111111111", completed: false },
};
const date = new Date(2026, 11, 11);

it("moves a due date by days and explains why it takes no time", () => {
  expect(rescheduleEvent(due, { date })).toMatchObject({
    ok: true,
    event: { allDay: true, startsAt: "2026-12-11", endsAt: "2026-12-12" },
  });
  expect(rescheduleEvent(due, { date, minute: 870 })).toEqual({
    ok: false,
    message: "A due date has no time. Schedule the task to give it one.",
  });
});

it("explains why an all-day event takes no time", () => {
  expect(rescheduleEvent(allDay, { date, minute: 870 })).toEqual({
    ok: false,
    message: "An all-day event has no start time.",
  });
});
