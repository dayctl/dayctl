import { expect, it } from "vitest";

import {
  findStoredOverrides,
  keepUnchangedValues,
  patchConfiguration,
  preferencesToUpdates,
  readConfiguration,
} from "./configurationDocument";
import type { ConfigurationData } from "./configurationDocument";
import { CONFIGURATION_FIELDS } from "./configurationSchema";
import { DEFAULT_PREFERENCES, LEGACY_DEFAULT_PREFERENCES } from "../preferences/preferences";
import type { Preferences } from "../preferences/preferences";

const CUSTOMIZED: Preferences = {
  advancedSettings: true,
  appearance: "dark",
  theme: "nord",
  darkTheme: "dracula",
  accent: "#aabbcc",
  appIcon: "black",
  sidebarMaterial: "solid",
  density: "compact",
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

const everyKey = Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[];

const CURRENT: ConfigurationData = { schema_version: 2 };

function save(next: Preferences, data = CURRENT, previous = DEFAULT_PREFERENCES) {
  return preferencesToUpdates(everyKey, previous, next).reduce(patchConfiguration, data);
}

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

it.each([{}, { schema_version: 1 }, { schema_version: "2" }])(
  "keeps the previous defaults for the existing file %o",
  (data) => {
    expect(readConfiguration(data).preferences).toEqual(LEGACY_DEFAULT_PREFERENCES);
  },
);

it("removes an override when a setting returns to its default", () => {
  const data = { appearance: { density: "compact", future: 1 } };
  const updates = preferencesToUpdates(
    ["density"],
    { ...DEFAULT_PREFERENCES, density: "compact" },
    DEFAULT_PREFERENCES,
  );

  expect(updates.reduce(patchConfiguration, data)).toEqual({ appearance: { future: 1 } });
});

it("treats a layout preset as the base for the settings it covers", () => {
  const focus = readConfiguration({ ...CURRENT, layout: { preset: "focus" } }).preferences;

  expect(focus).toMatchObject({ showToolbar: false, eventStyle: "minimal" });
  expect(save(focus)).toEqual({ ...CURRENT, layout: { preset: "focus" } });
  expect(save({ ...focus, showToolbar: true })).toEqual({
    ...CURRENT,
    layout: { preset: "focus", toolbar_visible: true },
  });
});

it("falls back to the preset when a covered value is invalid", () => {
  const { preferences, issues } = readConfiguration({
    layout: { preset: "focus" },
    events: { style: "glass" },
  });

  expect(preferences.eventStyle).toBe("minimal");
  expect(issues).toHaveLength(1);
});

it("reports each unsupported value and keeps the valid ones", () => {
  const { preferences, issues } = readConfiguration({
    appearance: { mode: "dark", accent: "red", radius: 7 },
    calendar: { visible_hours: { full_day: false, start: 20, end: 8 } },
    motion: "off",
  });

  expect(preferences).toMatchObject({ appearance: "dark", accent: "theme", radius: 6 });
  expect(preferences.visibleHours).toEqual(DEFAULT_PREFERENCES.visibleHours);
  expect(issues.map(({ path }) => path.join("."))).toEqual([
    "appearance.accent",
    "appearance.radius",
    "calendar.visible_hours.full_day",
    "calendar.visible_hours.start",
    "calendar.visible_hours.end",
    "motion",
  ]);
  expect(issues[1].message).toBe("appearance.radius is 7. Expected 0, 2, 4, 6, 8 or 12.");
});

it("accepts partial and differently written values", () => {
  const { preferences, issues } = readConfiguration({
    appearance: { accent: "#AABBCC" },
    calendar: { visible_hours: { full_day: false, start: 8 } },
    layout: { sidebar_sections: [{ id: "calendars" }] },
  });

  expect(issues).toEqual([]);
  expect(preferences.accent).toBe("#aabbcc");
  expect(preferences.visibleHours).toEqual({ fullDay: false, startHour: 8, endHour: 24 });
  expect(preferences.sidebarSections[0].id).toBe("calendars");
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

it("reports a file written for a newer schema", () => {
  expect(readConfiguration({ schema_version: 99 }).issues[0].message).toContain("newer version");
});

it("migrates stored preferences the file does not name", () => {
  const stored = { version: 1, font: "inter", density: "compact", vimEnabled: true };
  const data = { appearance: { density: "spacious" } };
  const migrated = findStoredOverrides(data, stored).reduce<ConfigurationData>(
    patchConfiguration,
    data,
  );

  expect(migrated).toEqual({
    appearance: { density: "spacious" },
    typography: { interface_family: "inter", calendar_family: "inter" },
  });
});

it("does not pin defaults over a preset from an existing file", () => {
  expect(findStoredOverrides({ layout: { preset: "focus" } }, { version: 1 })).toEqual([]);
  expect(findStoredOverrides({}, null)).toEqual([]);
  expect(findStoredOverrides({ schema_version: 1 }, { version: 2 })).toEqual([]);
});

it("writes the previous defaults for a user who has no file yet", () => {
  const migrated = findStoredOverrides(null, { version: 1 }).reduce(patchConfiguration, CURRENT);

  expect(readConfiguration(migrated)).toEqual({
    preferences: { ...LEGACY_DEFAULT_PREFERENCES, lastView: DEFAULT_PREFERENCES.lastView },
    issues: [],
  });
});

it("keeps references for values that did not change", () => {
  const same = structuredClone(CUSTOMIZED);
  const changed = keepUnchangedValues(CUSTOMIZED, { ...same, density: "spacious" });

  expect(keepUnchangedValues(CUSTOMIZED, same)).toBe(CUSTOMIZED);
  expect(changed.density).toBe("spacious");
  expect(changed.keymap).toBe(CUSTOMIZED.keymap);
});

it("reads aliases and keybindings and explains the ones it cannot use", () => {
  const { preferences, issues } = readConfiguration({
    schema_version: 2,
    aliases: { w: "view week", loop: "again", again: "loop", today: "sync", bad: 3 },
    keybindings: {
      "cmd+shift+t": "w",
      "cmd+n": "today",
      "cmd+q": "today",
      "ctrl+alt+x": "shell rm",
    },
  });

  expect(preferences.commandAliases.w).toBe("view week");
  expect(preferences.keybindings["cmd+shift+t"]).toBe("w");
  expect(issues.map(({ path }) => path.join("."))).toEqual([
    "aliases.bad",
    "aliases.loop",
    "aliases.again",
    "aliases.today",
    "keybindings.cmd+n",
    "keybindings.cmd+q",
    "keybindings.ctrl+alt+x",
  ]);
});

it("reports a command table that is not a table once", () => {
  expect(readConfiguration({ schema_version: 2, aliases: "w" }).issues).toHaveLength(1);
});
