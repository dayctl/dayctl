import { expect, it } from "vitest";

import { LAYOUT_PRESET_DEFINITIONS, findLayoutPreset, layoutPresetMatching } from "./layoutPresets";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";

it("matches the default preferences to the essential preset", () => {
  expect(layoutPresetMatching(DEFAULT_PREFERENCES)).toBe("essential");
});

it("reports no preset once a layout preference is customized", () => {
  expect(layoutPresetMatching({ ...DEFAULT_PREFERENCES, eventStyle: "outline" })).toBeUndefined();
});

it("resolves every preset back from its own preferences", () => {
  for (const preset of LAYOUT_PRESET_DEFINITIONS) {
    expect(layoutPresetMatching(preset.preferences)).toBe(preset.id);
  }
});

it("ignores an unknown preset id", () => {
  expect(findLayoutPreset("studio")).toBeUndefined();
});
