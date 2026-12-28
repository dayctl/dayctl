import { findLayoutPreset } from "../layouts/layoutPresets";
import { completePreferences } from "../preferences/preferenceParsing";
import { parsePreferences } from "../preferences/preferenceParsing";
import { LEGACY_DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import type { Preferences } from "../preferences/preferenceDefaults";
import {
  CONFIGURATION_FIELDS,
  CONFIGURATION_SCHEMA_VERSION,
  LEGACY_SCHEMA_VERSION,
} from "./configurationSchema";
import { encodedLeaves, isSameValue, isTable, readPath } from "./configurationValues";
import type { ConfigurationData, ConfigurationUpdate } from "./configurationValues";
import { findCommandIssues, findFieldIssues } from "./configurationIssues";
import type { ConfigurationIssue } from "./configurationIssues";

export function getConfigurationDefaults(data: ConfigurationData | null): Preferences {
  const version = data ? data.schema_version : CONFIGURATION_SCHEMA_VERSION;

  return typeof version === "number" && version > LEGACY_SCHEMA_VERSION
    ? DEFAULT_PREFERENCES
    : LEGACY_DEFAULT_PREFERENCES;
}

function withLayoutPreset(defaults: Preferences, preset: unknown): Preferences {
  return { ...defaults, ...findLayoutPreset(preset)?.preferences };
}

export function preferencesToUpdates(
  changed: readonly (keyof Preferences)[],
  previous: Preferences,
  next: Preferences,
  defaults: Preferences = DEFAULT_PREFERENCES,
): ConfigurationUpdate[] {
  const inherited = withLayoutPreset(defaults, next.layoutPreset);

  return CONFIGURATION_FIELDS.filter((field) => changed.includes(field.preference)).flatMap(
    (field) => {
      const base = encodedLeaves(field, inherited);
      const after = encodedLeaves(field, next);
      const removed = [...encodedLeaves(field, previous)].filter(([key]) => !after.has(key));

      return [
        ...removed.map(([, { path }]) => ({ path, value: null })),
        ...[...after].map(([key, { path, value }]) => ({
          path,
          value: isSameValue(value, base.get(key)?.value) ? null : value,
        })),
      ];
    },
  );
}

export function readConfiguration(source: ConfigurationData | null): {
  preferences: Preferences;
  issues: ConfigurationIssue[];
} {
  const data = source ?? {};
  const written = CONFIGURATION_FIELDS.flatMap((field) => {
    const value = readPath(data, field.key.split("."));

    return value === undefined ? [] : [{ field, value }];
  });
  const inherited = withLayoutPreset(
    getConfigurationDefaults(source),
    readPath(data, ["layout", "preset"]),
  );
  const raw: Record<string, unknown> = { ...inherited };

  for (const { field, value } of written) {
    raw[field.preference] = field.decode ? field.decode(value) : value;
  }

  const preferences = completePreferences(raw, inherited);
  const issues: ConfigurationIssue[] = [];

  for (const { field, value } of written) {
    issues.push(...findFieldIssues(field, value, preferences));
  }

  issues.push(...findCommandIssues(preferences));

  for (const section of new Set(CONFIGURATION_FIELDS.map(({ key }) => key.split(".")[0]))) {
    if (
      data[section] !== undefined &&
      !isTable(data[section]) &&
      !issues.some(({ path }) => path.length === 1 && path[0] === section)
    ) {
      issues.push({ path: [section], message: `${section} must be a table.` });
    }
  }

  const version = data.schema_version;

  if (version !== undefined && !(Number.isInteger(version) && (version as number) >= 0)) {
    issues.push({ path: ["schema_version"], message: "schema_version must be a whole number." });
  } else if (typeof version === "number" && version > CONFIGURATION_SCHEMA_VERSION) {
    issues.push({
      path: ["schema_version"],
      message: `This file was written for a newer version of dayctl (schema ${version}).`,
    });
  }

  return { preferences, issues };
}

export function findStoredOverrides(
  source: ConfigurationData | null,
  stored: unknown,
): ConfigurationUpdate[] {
  if (!isTable(stored)) return [];

  const data = source ?? {};
  const defaults = getConfigurationDefaults(source);
  const parsed = parsePreferences(stored);
  const missing = CONFIGURATION_FIELDS.filter(
    ({ key, preference }) =>
      readPath(data, key.split(".")) === undefined &&
      (preference in stored ||
        (stored.version === LEGACY_SCHEMA_VERSION &&
          !isSameValue(parsed[preference], defaults[preference]))),
  ).map(({ preference }) => preference);
  const next = missing.includes("layoutPreset")
    ? parsed
    : { ...parsed, layoutPreset: readConfiguration(source).preferences.layoutPreset };

  return preferencesToUpdates(missing, next, next, defaults).filter(({ value }) => value !== null);
}

export function keepUnchangedValues(previous: Preferences, next: Preferences): Preferences {
  const entries = Object.entries(next).map(([key, value]) => {
    const current = previous[key as keyof Preferences];

    return [key, isSameValue(current, value) ? current : (value as unknown)] as const;
  });

  return entries.every(([key, value]) => previous[key as keyof Preferences] === value)
    ? previous
    : (Object.fromEntries(entries) as unknown as Preferences);
}
