import { expect, it } from "vitest";
import { findStoredOverrides, readConfiguration } from "./configurationDocument";
import { patchConfiguration } from "./configurationValues";
import type { ConfigurationData } from "./configurationValues";

import { LEGACY_DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";

import { CURRENT } from "./configurationDocument.testSupport";

it.each([{}, { schema_version: 1 }, { schema_version: "2" }])(
  "keeps the previous defaults for the existing file %o",
  (data) => {
    expect(readConfiguration(data).preferences).toEqual(LEGACY_DEFAULT_PREFERENCES);
  },
);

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
