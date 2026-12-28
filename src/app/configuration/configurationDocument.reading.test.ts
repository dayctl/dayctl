import { expect, it } from "vitest";
import { readConfiguration } from "./configurationDocument";

import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";

import { CURRENT, save } from "./configurationDocument.testSupport";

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
