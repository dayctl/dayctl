// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import {
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_VERSION,
  loadPreferences,
  savePreferences,
} from "./preferences";
import { parsePreferences } from "./preferenceParsing";
import { LEGACY_DEFAULT_PREFERENCES } from "./preferenceDefaults";
import { DEFAULT_PREFERENCES } from "./preferenceDefaults";

beforeEach(() => localStorage.clear());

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

it("preserves disabled automatic patch updates", () => {
  expect(
    parsePreferences({
      version: PREFERENCES_VERSION,
      automaticPatchUpdates: false,
    }).automaticPatchUpdates,
  ).toBe(false);
});

it("adds disabled restoration to preferences from 0.2.0 without dropping settings", () => {
  expect(parsePreferences({ version: PREFERENCES_VERSION, timeFormat: "12h" })).toMatchObject({
    timeFormat: "12h",
    restoreSession: false,
    restoreWindow: false,
  });
});

it("enables animations for records written before the preference existed", () => {
  expect(parsePreferences({ version: 1, appearance: "dark" })).toMatchObject({
    appearance: "dark",
    motion: "balanced",
    activityIndicators: true,
    sidebarSections: LEGACY_DEFAULT_PREFERENCES.sidebarSections,
    repeatingDrag: "ask",
  });
});
