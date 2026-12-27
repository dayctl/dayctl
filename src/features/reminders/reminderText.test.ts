import { expect, it } from "vitest";

import { describeReminder } from "./reminderText";

const now = new Date(2026, 11, 7, 9, 50);
const options = { now, dateFormat: "DD.MM.YYYY", timeFormat: "24h" } as const;
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 11, day, hour, minute).toISOString();

it.each([
  [at(7, 10, 0), "10:00, in 10 min"],
  [at(7, 9, 50), "09:50, now"],
  [at(7, 9, 45), "09:45, started 5 min ago"],
  [at(8, 9, 0), "08.12.2026, 09:00, in 23 h"],
  [at(9, 9, 50), "09.12.2026, 09:50"],
])("describes a start at %s", (startsAt, text) => {
  expect(describeReminder({ startsAt, allDay: false }, options)).toBe(text);
});

it("describes all-day events by their day", () => {
  expect(describeReminder({ startsAt: "2026-12-07", allDay: true }, options)).toBe(
    "Today, all day",
  );
  expect(describeReminder({ startsAt: "2026-12-08", allDay: true }, options)).toBe(
    "08.12.2026, all day",
  );
});
