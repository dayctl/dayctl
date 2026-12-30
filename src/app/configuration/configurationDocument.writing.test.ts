import { expect, it } from "vitest";
import {
  keepUnchangedValues,
  preferencesToUpdates,
  readConfiguration,
} from "./configurationDocument";
import { patchConfiguration } from "./configurationValues";

import { CONFIGURATION_FIELDS } from "./configurationSchema";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import type { Preferences } from "../preferences/preferenceDefaults";
import { everyKey, CURRENT, save } from "./configurationDocument.testSupport";

const CUSTOMIZED: Preferences = {
  startupWorkspace: "tasks",
  workspaceOrder: ["tasks", "calendar"],
  taskSidebarSections: [
    { id: "tags", visible: true },
    { id: "views", visible: true },
    { id: "lists", visible: false },
  ],
  coloredIcons: false,
  taskView: "last",
  taskList: "work",
  taskLayout: "planning",
  taskWidth: "wide",
  taskGrouping: "priority",
  taskSort: "due",
  taskRowDetails: ["due", "tags"],
  taskBlockStyle: "filled",
  taskBlockDuration: 90,
  showTaskBlocks: false,
  showTaskDueDates: false,
  advancedSettings: true,
  appearance: "dark",
  theme: "nord",
  darkTheme: "dracula",
  accent: "#aabbcc",
  appIcon: "black",
  sidebarMaterial: "solid",
  density: "compact",
  interfaceScale: 125,
  radius: 12,
  layoutPreset: "focus",
  sidebarPosition: "right",
  showToolbar: true,
  showContextPanel: true,
  showGridLines: false,
  eventStyle: "outline",
  dimPastEvents: false,
  startupView: 3,
  lastView: "month",
  firstDayOfWeek: "sunday",
  timeFormat: "12h",
  dateFormat: "YYYY-MM-DD",
  eventDuration: 30,
  vimEnabled: false,
  visibleHours: { fullDay: false, startHour: 7, endHour: 21 },
  automaticPatchUpdates: false,
  showWhatsNew: false,
  calendarZoomMode: "semantic",
  showWeekNumbers: false,
  calendarScrollSnap: true,
  restoreSession: true,
  restoreWindow: true,
  font: "inter",
  fontSize: 14,
  calendarFont: "jetbrains-mono",
  calendarFontSize: 13,
  motion: "off",
  activityIndicators: false,
  sidebarSections: [
    { id: "timeline", visible: true },
    { id: "miniCalendar", visible: false },
    { id: "calendars", visible: true },
    { id: "tasks", visible: false },
  ],
  shortcutHints: false,
  showCursor: false,
  showStatusBar: false,
  showScheduledTime: false,
  keymap: { vim: { "calendar.nextDay": ["Mod+j"], "calendar.today": [] } },
  commandAliases: { gm: "goto next monday" },
  keybindings: { "cmd+shift+s": "sync" },
  dragHaptics: true,
  repeatingDrag: "occurrence",
  dragTilt: false,
  dragSensitivity: "high",
  longPressDrag: true,
  snapInterval: 5,
  nativeAlerts: false,
  inAppAlerts: false,
  alertSound: false,
  defaultReminders: [5, 60],
  allDayReminders: [-540, 900],
  syncedReminders: false,
  snoozeMinutes: 30,
  missedReminders: "history",
  alertDetails: false,
  alertHistoryDays: 1,
  runInBackground: true,
  showMenuBar: true,
  menuBarCountdown: true,
};

it("covers every preference except the last used view exactly once", () => {
  expect(CONFIGURATION_FIELDS.map((field) => field.preference).sort()).toEqual(
    everyKey.filter((key) => key !== "lastView").sort(),
  );
  expect(new Set(CONFIGURATION_FIELDS.map((field) => field.key)).size).toBe(
    CONFIGURATION_FIELDS.length,
  );
});

it("round-trips every customized preference without reporting issues", () => {
  expect(readConfiguration(save(CUSTOMIZED))).toEqual({
    preferences: { ...CUSTOMIZED, lastView: DEFAULT_PREFERENCES.lastView },
    issues: [],
  });
});

it("writes nothing for default preferences", () => {
  expect(save(DEFAULT_PREFERENCES)).toEqual(CURRENT);
  expect(readConfiguration(CURRENT)).toEqual({ preferences: DEFAULT_PREFERENCES, issues: [] });
  expect(readConfiguration(null)).toEqual({ preferences: DEFAULT_PREFERENCES, issues: [] });
});

it("removes an override when a setting returns to its default", () => {
  const data = { appearance: { density: "compact", future: 1 } };
  const updates = preferencesToUpdates(
    ["density"],
    { ...DEFAULT_PREFERENCES, density: "compact" },
    DEFAULT_PREFERENCES,
  );

  expect(updates.reduce(patchConfiguration, data)).toEqual({ appearance: { future: 1 } });
});

it("changes only the edited shortcut and keeps unknown commands", () => {
  const previous = { ...DEFAULT_PREFERENCES, keymap: { vim: { "calendar.today": ["g"] } } };
  const next = { ...DEFAULT_PREFERENCES, keymap: { vim: { "calendar.nextDay": ["Mod+j"] } } };
  const data = {
    keyboard: { keymap: { vim: { "calendar.today": ["g"], "future.command": ["x"] } } },
  };

  expect(preferencesToUpdates(["keymap"], previous, next).reduce(patchConfiguration, data)).toEqual(
    { keyboard: { keymap: { vim: { "future.command": ["x"], "calendar.nextDay": ["Mod+j"] } } } },
  );
});

it("never stores the last used view", () => {
  expect(preferencesToUpdates(["lastView"], DEFAULT_PREFERENCES, CUSTOMIZED)).toEqual([]);
});

it("keeps references for values that did not change", () => {
  const same = structuredClone(CUSTOMIZED);
  const changed = keepUnchangedValues(CUSTOMIZED, { ...same, density: "spacious" });

  expect(keepUnchangedValues(CUSTOMIZED, same)).toBe(CUSTOMIZED);
  expect(changed.density).toBe("spacious");
  expect(changed.keymap).toBe(CUSTOMIZED.keymap);
});
