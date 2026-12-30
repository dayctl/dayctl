// @vitest-environment jsdom
import { SIDEBAR_STORAGE_KEY } from "../layouts/sidebarLayout";

import { beforeEach, expect, it, vi } from "vitest";
import {
  PREFERENCES_VERSION,
  getStartupView,
  loadPreferences,
  savePreferences,
} from "./preferences";
import { parsePreferences } from "./preferenceParsing";
import { LEGACY_DEFAULT_PREFERENCES } from "./preferenceDefaults";
import { DEFAULT_PREFERENCES } from "./preferenceDefaults";

beforeEach(() => localStorage.clear());

it("starts new installations with the everyday defaults", () => {
  expect(DEFAULT_PREFERENCES).toEqual({
    startupWorkspace: "calendar",
    workspaceOrder: ["calendar", "tasks"],
    taskSidebarSections: [
      { id: "views", visible: true },
      { id: "lists", visible: true },
      { id: "tags", visible: true },
    ],
    coloredIcons: true,
    taskView: "today",
    taskList: "inbox",
    taskLayout: "list",
    taskWidth: "comfortable",
    taskGrouping: "schedule",
    taskSort: "manual",
    taskRowDetails: ["schedule", "due", "estimate", "subtasks", "tags", "list"],
    taskBlockStyle: "outline",
    taskBlockDuration: 30,
    showTaskBlocks: true,
    showTaskDueDates: true,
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
    interfaceScale: 100,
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
      { id: "tasks", visible: true },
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

it("persists disabled animations", () => {
  savePreferences({ ...DEFAULT_PREFERENCES, motion: "off" });

  expect(loadPreferences().motion).toBe("off");
  expect(parsePreferences({ version: 1, animationsEnabled: false }).motion).toBe("off");
});

it("carries a saved interface font over to the calendar", () => {
  const stored = parsePreferences({ version: PREFERENCES_VERSION, font: "inter", fontSize: 99 });

  expect(stored).toMatchObject({ calendarFont: "inter", fontSize: 13, calendarFontSize: 12 });
});
