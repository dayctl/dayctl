import { describe, expect, it } from "vitest";

import {
  DEFAULT_REPEAT,
  chooseRepeatPreset,
  monthlyChoices,
  normalizeRepeat,
} from "./recurrenceForm";
import { repeatToConfig } from "./recurrenceFormConfig";

const MONDAY = "2026-12-07";

describe("recurrence form", () => {
  it("does not repeat by default", () => {
    expect(repeatToConfig(DEFAULT_REPEAT, MONDAY)).toBeNull();
  });

  it("maps presets to a single interval and the start weekday", () => {
    const weekly = chooseRepeatPreset(DEFAULT_REPEAT, "weekly", MONDAY);

    expect(repeatToConfig(weekly, MONDAY)).toEqual({
      frequency: "weekly",
      interval: 1,
      weekdays: ["monday"],
      end: { kind: "never" },
    });
  });

  it("offers weekday positions that exist for the start date", () => {
    expect(monthlyChoices("2026-12-07")).toEqual(["dayOfMonth", "weekday"]);
    expect(monthlyChoices("2026-12-28")).toEqual(["dayOfMonth", "weekday", "lastWeekday"]);
    expect(monthlyChoices("2026-12-29")).toEqual(["dayOfMonth", "lastWeekday"]);
    expect(monthlyChoices("2026-12-22")).toEqual(["dayOfMonth", "weekday"]);
  });

  it("follows the start date when it moves", () => {
    const custom = chooseRepeatPreset(DEFAULT_REPEAT, "custom", MONDAY);
    const monthly = { ...custom, frequency: "monthly" as const, monthlyChoice: "weekday" as const };
    const moved = normalizeRepeat(monthly, MONDAY, "2026-12-29");

    expect(normalizeRepeat(custom, MONDAY, "2026-12-09").weekdays).toEqual(["wednesday"]);
    expect(moved.monthlyChoice).toBe("dayOfMonth");
  });

  it("rejects invalid numbers and end dates", () => {
    const custom = { ...chooseRepeatPreset(DEFAULT_REPEAT, "custom", MONDAY) };

    expect(() => repeatToConfig({ ...custom, interval: "0" }, MONDAY)).toThrow();
    expect(() => repeatToConfig({ ...custom, interval: "1.5" }, MONDAY)).toThrow();
    expect(() =>
      repeatToConfig({ ...custom, endKind: "afterCount", count: "1000" }, MONDAY),
    ).toThrow();
    expect(() =>
      repeatToConfig({ ...custom, endKind: "onDate", endDate: "2026-12-01" }, MONDAY),
    ).toThrow();
  });
});
