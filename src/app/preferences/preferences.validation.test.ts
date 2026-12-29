// @vitest-environment jsdom
import { FONTS } from "../../design-system/typography/fonts";
import { DATE_FORMATS } from "../../shared/dateFormat";
import { beforeEach, expect, it } from "vitest";
import { PREFERENCES_STORAGE_KEY, PREFERENCES_VERSION, loadPreferences } from "./preferences";
import { parsePreferences } from "./preferenceParsing";
import { LEGACY_DEFAULT_PREFERENCES } from "./preferenceDefaults";
import { DEFAULT_PREFERENCES } from "./preferenceDefaults";

beforeEach(() => localStorage.clear());

it("falls back per field for invalid values", () => {
  expect(
    parsePreferences({
      version: 1,
      appearance: "purple",
      startupView: 7,
      lastView: "last",
      firstDayOfWeek: "friday",
      timeFormat: "13h",
      eventDuration: 45,
      vimEnabled: "yes",
    }),
  ).toEqual(LEGACY_DEFAULT_PREFERENCES);

  expect(parsePreferences({ version: 1, appearance: "dark", eventDuration: 15 })).toEqual({
    ...LEGACY_DEFAULT_PREFERENCES,
    appearance: "dark",
    eventDuration: 15,
  });
});

it("defaults the theme when it is missing and falls back when it is invalid", () => {
  expect(parsePreferences({ version: 1, appearance: "dark" }).theme).toBe("default");

  for (const theme of ["unknown", 7, null, "", "Nord", { id: "nord" }]) {
    expect(parsePreferences({ version: 1, appearance: "dark", theme })).toMatchObject({
      appearance: "dark",
      theme: "default",
    });
  }

  expect(parsePreferences({ version: 1, theme: "tokyo-night" }).theme).toBe("tokyo-night");
});

it("ignores unknown versions and malformed storage", () => {
  expect(parsePreferences({ version: 3, appearance: "dark" })).toEqual(DEFAULT_PREFERENCES);
  expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
  expect(parsePreferences("dark")).toEqual(DEFAULT_PREFERENCES);

  localStorage.setItem(PREFERENCES_STORAGE_KEY, "{broken");
  expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
});

it("adds date format default to existing preferences and validates stored values", () => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, timeFormat: "12h" })).toMatchObject({
    timeFormat: "12h",
    dateFormat: "DD.MM.YYYY",
  });
  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      dateFormat: "MM/DD/YYYY",
    }).dateFormat,
  ).toBe("MM/DD/YYYY");

  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      dateFormat: "DD-YY-MM",
    }).dateFormat,
  ).toBe(DEFAULT_PREFERENCES.dateFormat);
});

it("rejects invalid automatic patch update preferences", () => {
  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      automaticPatchUpdates: "false",
    }).automaticPatchUpdates,
  ).toBe(true);
});

it("defaults calendar navigation preferences for old records and rejects malformed values", () => {
  expect(parsePreferences({ version: PREFERENCES_VERSION })).toMatchObject({
    calendarZoomMode: "time-grid",
    showWeekNumbers: false,
    calendarScrollSnap: false,
  });
  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      calendarZoomMode: "scale",
      showWeekNumbers: "yes",
      calendarScrollSnap: 1,
    }),
  ).toMatchObject({
    calendarZoomMode: "time-grid",
    showWeekNumbers: false,
    calendarScrollSnap: false,
  });
});

it.each(DATE_FORMATS)("keeps the stored %s date format", (dateFormat) => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, dateFormat }).dateFormat).toBe(
    dateFormat,
  );
});

it.each(["restoreSession", "restoreWindow"] as const)("validates %s", (key) => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, [key]: true })[key]).toBe(true);
  expect(parsePreferences({ version: PREFERENCES_VERSION, [key]: "true" })[key]).toBe(false);
});

it.each(FONTS.map((font) => font.id))("keeps the stored %s font", (font) => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, font }).font).toBe(font);
});

it.each([undefined, "comic", 7, "Inter"])(
  "replaces the font %s without losing settings",
  (font) => {
    expect(
      parsePreferences({ version: PREFERENCES_VERSION, appearance: "dark", font }),
    ).toMatchObject({ appearance: "dark", font: "system" });
  },
);

it("replaces a malformed animation value without resetting other preferences", () => {
  expect(parsePreferences({ version: 1, appearance: "dark", motion: "no" })).toMatchObject({
    appearance: "dark",
    motion: "balanced",
  });
});

it.each([
  ["system", "balanced"],
  ["on", "balanced"],
  ["off", "off"],
  ["playful", "playful"],
])("reads the stored animation choice %s as %s", (stored, expected) => {
  expect(parsePreferences({ version: 2, motion: stored }).motion).toBe(expected);
});
