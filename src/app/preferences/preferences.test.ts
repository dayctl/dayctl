import { SIDEBAR_STORAGE_KEY } from "../layouts/sidebarLayout";
import { FONTS } from "../../design-system/typography/fonts";
import { DATE_FORMATS } from "../../shared/dateFormat";
import { beforeEach, expect, it, vi } from "vitest";

import {
  DEFAULT_PREFERENCES,
  LEGACY_DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_VERSION,
  getStartupView,
  loadPreferences,
  parsePreferences,
  savePreferences,
} from "./preferences";

beforeEach(() => localStorage.clear());

it("starts new installations with the everyday defaults", () => {
  expect(DEFAULT_PREFERENCES).toEqual({
    advancedSettings: false,
    showCursor: false,
    showStatusBar: false,
    showScheduledTime: false,
    shortcutHints: true,
    keymap: {},
    commandAliases: {},
    keybindings: {},
    appearance: "system",
    theme: "default",
    darkTheme: "default",
    accent: "automatic",
    appIcon: "yellow",
    sidebarMaterial: "automatic",
    density: "comfortable",
    radius: 6,
    layoutPreset: "essential",
    sidebarPosition: "left",
    showToolbar: true,
    showContextPanel: false,
    showGridLines: true,
    eventStyle: "soft",
    dimPastEvents: true,
    startupView: "week",
    lastView: "week",
    firstDayOfWeek: "monday",
    timeFormat: "24h",
    dateFormat: "DD.MM.YYYY",
    eventDuration: 60,
    vimEnabled: false,
    visibleHours: {
      fullDay: true,
      startHour: 6,
      endHour: 24,
    },
    automaticPatchUpdates: true,
    showWhatsNew: true,
    calendarZoomMode: "time-grid",
    showWeekNumbers: false,
    calendarScrollSnap: false,
    restoreSession: false,
    restoreWindow: false,
    font: "system",
    fontSize: 13,
    calendarFont: "system",
    calendarFontSize: 12,
    motion: "balanced",
    activityIndicators: false,
    sidebarSections: [
      { id: "miniCalendar", visible: true },
      { id: "timeline", visible: false },
      { id: "calendars", visible: true },
    ],
    dragHaptics: false,
    dragTilt: true,
    dragSensitivity: "standard",
    longPressDrag: false,
    snapInterval: 15,
    nativeAlerts: true,
    inAppAlerts: true,
    alertSound: true,
    defaultReminders: [10],
    allDayReminders: [],
    syncedReminders: true,
    snoozeMinutes: 10,
    missedReminders: "notify",
    alertDetails: true,
    alertHistoryDays: 7,
    runInBackground: false,
    showMenuBar: false,
    menuBarCountdown: false,
    repeatingDrag: "ask",
  });
});

it("keeps the previous defaults for records written before the everyday defaults", () => {
  expect(parsePreferences({ version: 1 })).toEqual({
    ...DEFAULT_PREFERENCES,
    advancedSettings: true,
    accent: "theme",
    layoutPreset: "workspace",
    startupView: "last",
    lastView: "month",
    showCursor: true,
    showStatusBar: true,
    showScheduledTime: true,
    showWeekNumbers: true,
    activityIndicators: true,
    vimEnabled: true,
    sidebarSections: DEFAULT_PREFERENCES.sidebarSections.map(({ id }) => ({ id, visible: true })),
  });
});

it("recognizes an existing installation that never changed a preference", () => {
  localStorage.setItem(SIDEBAR_STORAGE_KEY, "{}");

  expect(loadPreferences()).toEqual(LEGACY_DEFAULT_PREFERENCES);
});

it("keeps the everyday defaults on the second launch of a new installation", () => {
  expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  localStorage.setItem(SIDEBAR_STORAGE_KEY, "{}");

  expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
});

it("round-trips saved preferences", () => {
  const next = {
    ...DEFAULT_PREFERENCES,
    appearance: "dark" as const,
    startupView: "last" as const,
    lastView: 4 as const,
    firstDayOfWeek: "sunday" as const,
    timeFormat: "12h" as const,
    dateFormat: "YYYY-MM-DD" as const,
    eventDuration: 90 as const,
    vimEnabled: false,
  };

  savePreferences(next);

  expect(loadPreferences()).toEqual(next);
  expect(getStartupView(next)).toBe(4);
  expect(getStartupView({ ...next, startupView: "week" })).toBe("week");
});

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

it("keeps working when storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("denied");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });

  expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  expect(() => savePreferences(DEFAULT_PREFERENCES)).not.toThrow();

  vi.restoreAllMocks();
});

it("leaves the sidebar layout key untouched", () => {
  localStorage.setItem(SIDEBAR_STORAGE_KEY, '{"width":300}');
  savePreferences(DEFAULT_PREFERENCES);

  expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('{"width":300}');
});

it("drops the removed pointer preferences and keeps everything else", () => {
  const keymap = { vim: { "calendar.nextDay": ["Mod+j"] } };

  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({
      version: PREFERENCES_VERSION,
      keyboardOnly: true,
      hidePointer: true,
      vimEnabled: true,
      shortcutHints: false,
      keymap,
    }),
  );

  const loaded = loadPreferences();

  expect(loaded).not.toHaveProperty("keyboardOnly");
  expect(loaded).not.toHaveProperty("hidePointer");
  expect(loaded).toMatchObject({ vimEnabled: true, shortcutHints: false, keymap });

  savePreferences(loaded);

  expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).not.toHaveProperty(
    "keyboardOnly",
  );
});

it("defaults to automatic patch updates for existing preferences", () => {
  expect(parsePreferences({ version: PREFERENCES_VERSION }).automaticPatchUpdates).toBe(true);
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

it("preserves disabled automatic patch updates", () => {
  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      automaticPatchUpdates: false,
    }).automaticPatchUpdates,
  ).toBe(false);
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

it("adds disabled restoration to preferences from 0.2.0 without dropping settings", () => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, timeFormat: "12h" })).toMatchObject({
    timeFormat: "12h",
    restoreSession: false,
    restoreWindow: false,
  });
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

it("enables animations for records written before the preference existed", () => {
  expect(parsePreferences({ version: 1, appearance: "dark" })).toMatchObject({
    appearance: "dark",
    motion: "balanced",
    activityIndicators: true,
    sidebarSections: LEGACY_DEFAULT_PREFERENCES.sidebarSections,
    repeatingDrag: "ask",
  });
});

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

it("persists disabled animations", () => {
  savePreferences({ ...DEFAULT_PREFERENCES, motion: "off" });

  expect(loadPreferences().motion).toBe("off");
  expect(parsePreferences({ version: 1, animationsEnabled: false }).motion).toBe("off");
});

it("carries a saved interface font over to the calendar", () => {
  const stored = parsePreferences({ version: PREFERENCES_VERSION, font: "inter", fontSize: 99 });

  expect(stored).toMatchObject({ calendarFont: "inter", fontSize: 13, calendarFontSize: 12 });
});
