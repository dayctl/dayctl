import { describe, expect, it } from "vitest";

import { getDateKey } from "./calendarDate";
import { describeDestination, getDateSuggestions, parseDateExpression } from "./dateExpression";
import type { DateExpressionContext } from "./dateExpression";

const context: DateExpressionContext = {
  today: new Date(2026, 11, 28),
  selected: new Date(2027, 1, 3),
  format: "DD.MM.YYYY",
};

function resolve(text: string, changes: Partial<DateExpressionContext> = {}): string {
  const result = parseDateExpression(text, { ...context, ...changes });

  if (!result.ok) return result.message;

  return result.minute === undefined
    ? getDateKey(result.date)
    : `${getDateKey(result.date)} ${result.minute}`;
}

const key = /^\d{4}-\d{2}-\d{2}(?: \d+)?$/;

describe("parseDateExpression", () => {
  it.each([
    ["today", "2026-12-28"],
    ["Tomorrow", "2026-12-29"],
    ["yesterday", "2026-12-27"],
    ["monday", "2026-12-28"],
    ["next monday", "2027-01-04"],
    ["last monday", "2026-12-21"],
    ["last friday", "2026-12-25"],
    ["next fri", "2027-01-01"],
    ["this friday", "2027-01-01"],
    ["next week", "2027-01-04"],
    ["next month", "2027-01-28"],
    ["last year", "2025-12-28"],
    ["+3d", "2026-12-31"],
    ["-2w", "2026-12-14"],
    ["+1m", "2027-01-28"],
    ["+1y", "2027-12-28"],
    ["2027-01-04", "2027-01-04"],
    ["2027/1/4", "2027-01-04"],
    ["4.1.2027", "2027-01-04"],
    ["04.01.2027", "2027-01-04"],
    ["4.1.", "2026-01-04"],
    ["week 12", "2026-03-16"],
    ["week 12 2027", "2027-03-22"],
    ["w1 2027", "2027-01-04"],
    ["week 53", "2026-12-28"],
    ["january", "2026-01-01"],
    ["january 2027", "2027-01-01"],
    ["4 january 2027", "2027-01-04"],
    ["Jan 4", "2026-01-04"],
    ["2027", "2027-01-01"],
    ["14:30", "2027-02-03 870"],
    ["2pm", "2027-02-03 840"],
    ["12 am", "2027-02-03 0"],
    ["tomorrow 14:30", "2026-12-29 870"],
    ["4.1.2027 9:05", "2027-01-04 545"],
  ])("resolves %s", (text, expected) => {
    expect(resolve(text)).toBe(expected);
  });

  it.each([
    "",
    "next",
    "31.2.2027",
    "29.2.2027",
    "2027-13-01",
    "4.1.27",
    "week 0",
    "week 53 2027",
    "week 60",
    "25:00",
    "13pm",
    "january 32",
    "+99999y",
    "soon",
    "constructor",
    "next constructor",
    "toString monday",
    "tomorrow monday",
  ])("rejects %s with a message", (text) => {
    expect(resolve(text)).not.toMatch(key);
  });

  it("reads numeric dates in the configured order and never swaps them", () => {
    expect(resolve("4/1/2027", { format: "MM/DD/YYYY" })).toBe("2027-04-01");
    expect(resolve("4/1/2027", { format: "DD/MM/YYYY" })).toBe("2027-01-04");
    expect(resolve("4.1.2027", { format: "YYYY-MM-DD" })).toBe("2027-01-04");
    expect(resolve("31/12/2027", { format: "MM/DD/YYYY" })).toContain("month and day");
    expect(resolve("2027-01-04", { format: "MM/DD/YYYY" })).toBe("2027-01-04");
  });

  it("keeps leap days and clamps shorter months", () => {
    const leap = new Date(2028, 1, 29);

    expect(resolve("29.2.2028")).toBe("2028-02-29");
    expect(resolve("+1y", { today: leap })).toBe("2029-02-28");
    expect(resolve("+1m", { today: new Date(2027, 0, 31) })).toBe("2027-02-28");
    expect(resolve("last month", { today: new Date(2027, 2, 31) })).toBe("2027-02-28");
  });

  it("uses the ISO week year around new year", () => {
    expect(resolve("week 53", { today: new Date(2027, 0, 1) })).toBe("2026-12-28");
    expect(resolve("week 1", { today: new Date(2025, 11, 30) })).toBe("2025-12-29");
  });

  it("counts calendar days across daylight saving changes", () => {
    for (const today of [new Date(2027, 2, 27), new Date(2027, 2, 13), new Date(2027, 9, 30)]) {
      const next = parseDateExpression("+1d", { ...context, today });

      expect(next.ok && [next.date.getDate(), next.date.getHours()]).toEqual([
        today.getDate() + 1,
        0,
      ]);
    }
  });

  it("follows the configured first day for this week", () => {
    const today = new Date(2026, 11, 30);

    expect(resolve("this sunday", { today })).toBe("2027-01-03");
    expect(resolve("this sunday", { today, weekStart: 0 })).toBe("2026-12-27");
  });

  it("understands month and weekday names of the system language", () => {
    expect(resolve("4. ledna 2027", { locale: "cs" })).toBe("2027-01-04");
    expect(resolve("next pondělí", { locale: "cs" })).toBe("2027-01-04");
    expect(resolve("march 2027", { locale: "cs" })).toBe("2027-03-01");
  });
});

it("describes the destination with its weekday", () => {
  expect(
    describeDestination({ date: new Date(2027, 0, 4), minute: 870 }, "DD.MM.YYYY", "24h"),
  ).toBe("Monday, 04.01.2027 at 14:30");
});

it("only suggests dates that parse", () => {
  for (const suggestion of getDateSuggestions(context.today)) {
    expect(resolve(suggestion), suggestion).toMatch(key);
  }
});
