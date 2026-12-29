// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { getShortcutGroups } from "../../../app/keyboard/shortcutGroups";
import { getSettingsSearchEntries, SETTINGS_SEARCH_IDS } from "./settingsSearchCatalog";
import { getShortcutSearchId, searchSettings } from "./settingsSearch";

const entries = getSettingsSearchEntries({
  updates: true,
  launchAtLogin: true,
  restoreWindow: true,
  appIcon: true,
  sidebarMaterial: true,
  haptics: true,
  configuration: true,
  notifications: true,
});

describe("settings search", () => {
  it.each([
    ["font family", SETTINGS_SEARCH_IDS.fontFamily],
    ["appearance typography", SETTINGS_SEARCH_IDS.fontFamily],
    ["jetbrains mono", SETTINGS_SEARCH_IDS.fontFamily],
    ["restore last session", SETTINGS_SEARCH_IDS.restoreSession],
    ["time grid zoom", SETTINGS_SEARCH_IDS.pinchGesture],
    ["resume selected date", SETTINGS_SEARCH_IDS.restoreSession],
  ])("finds %s by label, section, option, or alias", (query, id) => {
    expect(searchSettings(entries, query).map((result) => result.id)).toContain(id);
  });

  it("searches fixed shortcuts for the active profile only", () => {
    const vim = searchSettings(entries, ":today", {}, "vim");

    expect(vim.some((result) => result.shortcut === ":today")).toBe(true);
    expect(searchSettings(entries, ":today", {}, "standard")).toEqual([]);
  });

  it("searches effective shortcuts in any spelling and ignores replaced defaults", () => {
    const labels = (query: string, keymap = {}) =>
      searchSettings(entries, query, keymap)
        .filter((result) => result.keymap?.profile === "standard")
        .map(({ label }) => label);

    for (const query of ["mod k", "cmd+k", "Ctrl+K"]) {
      expect(labels(query)).toContain("Command palette");
    }

    expect(labels("Mod+j", { standard: { "palette.open": ["Mod+j"] } })).toContain(
      "Command palette",
    );
    expect(labels("Mod+k", { standard: { "palette.open": ["Mod+j"] } })).not.toContain(
      "Command palette",
    );
  });

  it("finds the other profile by sequence and keeps Vim letters case-sensitive", () => {
    const keymap = { vim: { "calendar.nextDay": ["g"], "calendar.previousDay": ["G"] } };
    const find = (query: string) =>
      searchSettings([], query, keymap).flatMap(({ keymap: target }) =>
        target?.profile === "vim" ? [target.command] : [],
      );

    expect(find("g")).toContain("calendar.nextDay");
    expect(find("g")).not.toContain("calendar.previousDay");
    expect(find("G")).toContain("calendar.previousDay");
    expect(find("G")).not.toContain("calendar.nextDay");
    expect(searchSettings([], "g", keymap)[0]?.group).toContain("Vim");
  });

  it("lists each editable command once per matching profile", () => {
    const ids = searchSettings(entries, "day").map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("excludes unavailable platform and update controls", () => {
    const available = getSettingsSearchEntries({
      updates: false,
      launchAtLogin: false,
      restoreWindow: false,
      appIcon: false,
      sidebarMaterial: false,
      haptics: false,
      configuration: false,
      notifications: false,
    });

    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.launchAtLogin);
    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.restoreWindow);
    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.appIcon);
    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.sidebarMaterial);
    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.dragHaptics);
    expect(available.some(({ group }) => group === "Updates")).toBe(false);
  });

  it("returns no settings for empty and unmatched queries", () => {
    expect(searchSettings(entries, "  ")).toEqual([]);
    expect(searchSettings(entries, "nothing matches this")).toEqual([]);
  });

  it("keeps setting results in catalog order", () => {
    const ids = searchSettings(entries, "appearance").map(({ id }) => id);

    expect(ids).toEqual(entries.map(({ id }) => id).filter((id) => ids.includes(id)));
    expect(ids[0]).toBe(SETTINGS_SEARCH_IDS.colorMode);
    expect(ids).toContain(SETTINGS_SEARCH_IDS.eventStyle);
  });

  it("marks options that only advanced settings show", () => {
    const find = (query: string) => searchSettings(entries, query)[0];

    expect(find("corner radius").advanced).toBe(true);
    expect(find("color mode").advanced).toBeUndefined();
  });

  it.each([
    "theme",
    "palette",
    "dracula",
    "alucard",
    "latte",
    "mocha",
    "nord dark",
    "gruvbox light",
    "solarized",
    "tokyo night day",
    "appearance theme",
  ])("finds the theme setting by %s", (query) => {
    expect(searchSettings(entries, query).map(({ id }) => id)).toContain(SETTINGS_SEARCH_IDS.theme);
  });

  it.each(["motion", "transitions", "animation", "reduce motion"])(
    "finds the animation setting by %s",
    (query) => {
      expect(searchSettings(entries, query).map(({ id }) => id)).toContain(
        SETTINGS_SEARCH_IDS.animations,
      );
    },
  );

  it("lists labels that start with the query first", () => {
    expect(searchSettings(entries, "next month")[0]?.label).toBe("Next month");
  });

  it("keeps setting IDs unique", () => {
    const ids = entries.map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives shortcut targets stable unique selector-safe IDs", () => {
    const ids = getShortcutGroups().flatMap((group) =>
      group.rows.map((row) => getShortcutSearchId(group, row)),
    );

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
  });
});
