import { expect, it } from "vitest";

import { formatClockMinute, formatClockTime, formatDuration, formatMinute } from "./formatters";

it("keeps the internal minute format as 24-hour wall-clock text", () => {
  expect(formatMinute(0)).toBe("00:00");
  expect(formatMinute(13 * 60 + 5)).toBe("13:05");
});

it("formats the 24-hour display", () => {
  expect(formatClockMinute(0, "24h")).toBe("00:00");
  expect(formatClockMinute(12 * 60, "24h")).toBe("12:00");
  expect(formatClockMinute(23 * 60 + 59, "24h")).toBe("23:59");
});

it("formats midnight, noon and the PM hours in the 12-hour display", () => {
  expect(formatClockMinute(0, "12h")).toBe("12:00 AM");
  expect(formatClockMinute(30, "12h")).toBe("12:30 AM");
  expect(formatClockMinute(9 * 60 + 5, "12h")).toBe("9:05 AM");
  expect(formatClockMinute(12 * 60, "12h")).toBe("12:00 PM");
  expect(formatClockMinute(12 * 60 + 45, "12h")).toBe("12:45 PM");
  expect(formatClockMinute(13 * 60, "12h")).toBe("1:00 PM");
  expect(formatClockMinute(23 * 60 + 59, "12h")).toBe("11:59 PM");
});

it("formats dates from local wall-clock time", () => {
  const date = new Date(2026, 11, 7, 15, 20);

  expect(formatClockTime(date, "24h")).toBe("15:20");
  expect(formatClockTime(date, "12h")).toBe("3:20 PM");
});

it("formats a duration without empty parts", () => {
  expect(formatDuration(45)).toBe("45m");
  expect(formatDuration(120)).toBe("2h");
  expect(formatDuration(210)).toBe("3h 30m");
});
