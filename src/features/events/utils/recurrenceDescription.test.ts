import { describe, expect, it } from "vitest";

import type { RecurrenceConfig } from "../event.types";
import { describeRecurrence } from "./recurrenceDescription";

const never = { kind: "never" } as const;
const MONDAY = "2026-12-07";

const cases: [string, RecurrenceConfig, string, string | null][] = [
  ["daily", { frequency: "daily", interval: 1, end: never }, MONDAY, "Repeats every day"],
  [
    "weekday",
    { frequency: "weekly", interval: 1, weekdays: ["monday"], end: never },
    MONDAY,
    "Repeats every Monday",
  ],
  [
    "custom weekly",
    { frequency: "weekly", interval: 2, weekdays: ["monday", "friday"], end: never },
    MONDAY,
    "Repeats every 2 weeks on Monday and Friday",
  ],
  [
    "last weekday",
    {
      frequency: "monthly",
      interval: 1,
      monthly: { kind: "weekdayPosition", position: -1 },
      end: never,
    },
    "2026-12-25",
    "Repeats on the last Friday of each month",
  ],
  [
    "monthly date",
    { frequency: "monthly", interval: 3, monthly: { kind: "dayOfMonth" }, end: never },
    MONDAY,
    "Repeats every 3 months on day 7",
  ],
  [
    "until",
    { frequency: "daily", interval: 1, end: { kind: "onDate", date: "2026-12-31" } },
    MONDAY,
    "Repeats every day, until December 31",
  ],
  [
    "count",
    { frequency: "daily", interval: 1, end: { kind: "afterCount", count: 10 } },
    MONDAY,
    "Repeats every day, 10 times",
  ],
  [
    "yearly",
    { frequency: "yearly", interval: 1, end: never },
    MONDAY,
    "Repeats every year on December 7",
  ],
  ["incomplete", { frequency: "weekly", interval: 1, end: never }, MONDAY, null],
];

describe("recurrence descriptions", () => {
  it.each(cases)("describes %s", (_name, config, date, expected) => {
    expect(describeRecurrence(config, date)).toBe(expected);
  });
});
