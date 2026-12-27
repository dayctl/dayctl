import { expect, it } from "vitest";

import { formatReminder, readReminders } from "./reminders";

it.each([
  [0, false, "At time of event"],
  [1, false, "1 minute before"],
  [90, false, "90 minutes before"],
  [120, false, "2 hours before"],
  [1440, false, "1 day before"],
  [20_160, false, "2 weeks before"],
  [-15, false, "15 minutes after start"],
  [-540, true, "On the day at 9:00 AM"],
  [0, true, "On the day at 12:00 AM"],
  [900, true, "1 day before at 9:00 AM"],
  [9540, true, "1 week before at 9:00 AM"],
  [-1440, true, "The day after at 12:00 AM"],
])("describes %i minutes (all day: %s) as %s", (minutes, allDay, text) => {
  expect(formatReminder(minutes, allDay, "12h")).toBe(text);
});

it("accepts only a short list of supported lead times, without duplicates", () => {
  expect(readReminders([60, 5, 60])).toEqual([5, 60]);
  expect(readReminders([])).toEqual([]);

  for (const value of [
    undefined,
    10,
    ["10"],
    [1.5],
    [40_321],
    [-1441],
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
  ]) {
    expect(readReminders(value)).toBeNull();
  }
});
