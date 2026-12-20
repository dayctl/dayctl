import { expect, it } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { getDayActivity } from "./dayActivity";

const event = (id: string, startsAt: string, endsAt: string, calendarId = "a"): CalendarEvent => ({
  id,
  title: id,
  calendarId,
  startsAt,
  endsAt,
  allDay: true,
});

const days = [1, 2, 3].map((day) => new Date(2026, 0, day));

it("counts visible events on every day they cover, with distinct colors", () => {
  const activity = getDayActivity(
    [
      event("trip", "2026-01-01", "2026-01-03"),
      event("same-color", "2026-01-01", "2026-01-02"),
      event("hidden", "2026-01-03", "2026-01-04", "hidden"),
    ],
    days,
    new Map([["a", "#111111"]]),
  );

  expect(activity.get("2026-01-01")).toEqual({
    eventCount: 2,
    eventColors: ["#111111"],
    taskCount: 0,
  });
  expect(activity.get("2026-01-02")?.eventCount).toBe(1);
  expect(activity.has("2026-01-03")).toBe(false);
});
