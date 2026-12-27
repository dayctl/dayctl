import { expect, it } from "vitest";

import { getCalendarContrastColor } from "./calendarColor";

it.each([
  ["#8b5cf6", "#ffffff"],
  ["#4f7df3", "#ffffff"],
  ["#64748b", "#ffffff"],
  ["#f59e0b", "#000000"],
  ["#facc15", "#000000"],
])("draws a legible checkmark on %s", (background, expected) => {
  expect(getCalendarContrastColor(background)).toBe(expected);
});
