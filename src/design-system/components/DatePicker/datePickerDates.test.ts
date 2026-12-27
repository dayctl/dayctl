import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { parseDateInput } from "./datePickerDates";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 7, 12) });
});

afterEach(() => vi.useRealTimers());

it.each([
  ["2027-01-04", "2027-01-04"],
  ["4.1.2027", "2027-01-04"],
  ["tomorrow", "2026-12-08"],
  ["next friday", "2026-12-11"],
  ["+1m", "2027-01-07"],
  ["tomorrow 14:30", null],
  ["29.2.2027", null],
  ["someday", null],
])("reads %s in a date field as %s", (input, expected) => {
  expect(parseDateInput(input, "DD.MM.YYYY")).toBe(expected);
});
