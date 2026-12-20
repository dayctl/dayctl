import { expect, it } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { formatScheduledTime, getScheduledMinutes } from "./scheduledTime";

const at = (hour: number) => Date.UTC(2026, 0, 5, hour);
const event = (from: number, to: number, allDay = false): CalendarEvent => ({
  id: `${from}-${to}`,
  title: "Busy",
  startsAt: new Date(at(from)).toISOString(),
  endsAt: new Date(at(to)).toISOString(),
  allDay,
});

it("counts overlapping time once, clips to the range and skips all-day events", () => {
  const events = [event(9, 11), event(10, 12), event(10, 11), event(13, 20), event(0, 23, true)];

  expect(getScheduledMinutes(events, at(8), at(14))).toBe(240);
  expect(getScheduledMinutes([], at(8), at(14))).toBe(0);
});

it("formats hours and minutes", () => {
  expect([0, 45, 120, 150].map(formatScheduledTime)).toEqual([
    "0m scheduled",
    "45m scheduled",
    "2h scheduled",
    "2h 30m scheduled",
  ]);
});
