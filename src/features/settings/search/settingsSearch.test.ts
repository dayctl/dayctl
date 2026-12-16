import { describe, expect, it } from "vitest";

import { getShortcutGroups } from "../../../app/keyboard/shortcutReference";
import { getSettingsSearchEntries, SETTINGS_SEARCH_IDS } from "./settingsSearchCatalog";
import { getShortcutSearchId, searchSettings } from "./settingsSearch";

const entries = getSettingsSearchEntries({
  updates: true,
  launchAtLogin: true,
  restoreWindow: true,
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

  it("searches shortcut groups, modes, bindings, and command-line commands", () => {
    expect(searchSettings(entries, ":today").some((result) => result.shortcut === ":today")).toBe(
      true,
    );
    expect(searchSettings(entries, "visual selection").some((result) => result.shortcut)).toBe(
      true,
    );
    expect(
      searchSettings(entries, "Ctrl+K").some(
        (result) => result.label === "Search events and commands",
      ),
    ).toBe(true);
  });

  it("preserves case-sensitive Vim binding matching", () => {
    const groups = [
      {
        name: "Calendar",
        context: "calendar" as const,
        rows: [
          { keys: "g", description: "Move forward", modes: ["normal" as const] },
          { keys: "G", description: "Month boundary", modes: ["normal" as const] },
        ],
      },
    ];

    expect(searchSettings([], "g", groups).map(({ shortcut }) => shortcut)).toEqual(["g"]);
    expect(searchSettings([], "G", groups).map(({ shortcut }) => shortcut)).toEqual(["G"]);
  });

  it("excludes unavailable platform and update controls", () => {
    const available = getSettingsSearchEntries({
      updates: false,
      launchAtLogin: false,
      restoreWindow: false,
    });

    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.launchAtLogin);
    expect(available.map(({ id }) => id)).not.toContain(SETTINGS_SEARCH_IDS.restoreWindow);
    expect(available.some(({ section }) => section === "updates")).toBe(false);
  });

  it("returns no settings for empty and unmatched queries", () => {
    expect(searchSettings(entries, "  ")).toEqual([]);
    expect(searchSettings(entries, "nothing matches this")).toEqual([]);
  });

  it("keeps setting results in catalog order", () => {
    expect(searchSettings(entries, "appearance").map(({ id }) => id)).toEqual([
      SETTINGS_SEARCH_IDS.colorMode,
      SETTINGS_SEARCH_IDS.theme,
      SETTINGS_SEARCH_IDS.fontFamily,
      SETTINGS_SEARCH_IDS.animations,
    ]);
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
