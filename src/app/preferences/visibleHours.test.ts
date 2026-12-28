import { describe, expect, it } from "vitest";

import { DEFAULT_VISIBLE_HOURS, parseVisibleHours } from "./visibleHours";

import { PREFERENCES_VERSION } from "./preferences";
import { parsePreferences } from "./preferenceParsing";

describe("parseVisibleHours", () => {
  it("uses the full day by default", () => {
    expect(parseVisibleHours(undefined)).toEqual(DEFAULT_VISIBLE_HOURS);
  });

  it("preserves a valid custom range", () => {
    const value = {
      fullDay: false,
      startHour: 6,
      endHour: 22,
    };

    expect(parseVisibleHours(value)).toEqual(value);
  });

  it("preserves custom hours while full day is enabled", () => {
    const value = {
      fullDay: true,
      startHour: 8,
      endHour: 20,
    };

    expect(parseVisibleHours(value)).toEqual(value);
  });

  it.each([
    null,
    {},
    { fullDay: false, startHour: -1, endHour: 24 },
    { fullDay: false, startHour: 6, endHour: 25 },
    { fullDay: false, startHour: 22, endHour: 6 },
    { fullDay: false, startHour: 6, endHour: 6 },
    { fullDay: false, startHour: 6.5, endHour: 24 },
    { fullDay: false, startHour: "6", endHour: 24 },
    { fullDay: "false", startHour: 6, endHour: 24 },
  ])("rejects invalid visible hours: %j", (value) => {
    expect(parseVisibleHours(value)).toEqual(DEFAULT_VISIBLE_HOURS);
  });

  it("loads existing preferences without a visible hours field", () => {
    const preferences = parsePreferences({
      version: PREFERENCES_VERSION,
      appearance: "dark",
      vimEnabled: false,
    });

    expect(preferences.visibleHours).toEqual(DEFAULT_VISIBLE_HOURS);

    expect(preferences.appearance).toBe("dark");
    expect(preferences.vimEnabled).toBe(false);
  });
});
