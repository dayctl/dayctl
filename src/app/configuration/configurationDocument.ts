import type { CommandIssue } from "../commands/commandAliases";
import { resolveCommandKeyboard } from "../keyboard/commandBindings";
import { findLayoutPreset } from "../layouts/layoutPresets";
import {
  DEFAULT_PREFERENCES,
  LEGACY_DEFAULT_PREFERENCES,
  completePreferences,
  parsePreferences,
} from "../preferences/preferences";
import type { Preferences } from "../preferences/preferences";
import {
  CONFIGURATION_FIELDS,
  CONFIGURATION_SCHEMA_VERSION,
  LEGACY_SCHEMA_VERSION,
} from "./configurationSchema";
import type { ConfigurationField } from "./configurationSchema";

export type ConfigurationData = Record<string, unknown>;

export interface ConfigurationUpdate {
  path: readonly string[];
  value: unknown;
}

export interface ConfigurationIssue {
  path: readonly string[];
  message: string;
}

function isTable(value: unknown): value is ConfigurationData {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(table: ConfigurationData, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, key);
}

export function isSameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;

  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => isSameValue(item, right[i]));
  }

  if (!isTable(left) || !isTable(right)) return false;

  const keys = Object.keys(left);

  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => hasOwn(right, key) && isSameValue(left[key], right[key]))
  );
}

function readPath(data: ConfigurationData, path: readonly string[]): unknown {
  return path.reduce<unknown>(
    (value, segment) => (isTable(value) && hasOwn(value, segment) ? value[segment] : undefined),
    data,
  );
}

export function patchConfiguration(
  data: ConfigurationData,
  { path, value }: ConfigurationUpdate,
): ConfigurationData {
  const [segment, ...rest] = path;
  const { [segment]: current, ...others } = data;

  if (rest.length === 0) {
    return value === null ? others : { ...data, [segment]: value };
  }

  if (current !== undefined ? !isTable(current) : value === null) return data;

  return {
    ...data,
    [segment]: patchConfiguration(isTable(current) ? current : {}, { path: rest, value }),
  };
}

function leaves(value: unknown, path: readonly string[]): ConfigurationUpdate[] {
  return isTable(value)
    ? Object.entries(value).flatMap(([key, entry]) => leaves(entry, [...path, key]))
    : [{ path, value }];
}

function encodedLeaves(field: ConfigurationField, preferences: Preferences) {
  const value = preferences[field.preference];
  const encoded = field.encode ? field.encode(value as never) : value;

  return new Map(
    leaves(encoded, field.key.split(".")).map((leaf) => [JSON.stringify(leaf.path), leaf]),
  );
}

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

function findCommandIssues(preferences: Preferences): ConfigurationIssue[] {
  const { aliasIssues, bindingIssues } = resolveCommandKeyboard(preferences);
  const describeIssue = (table: string, { key, message }: CommandIssue) => ({
    path: [table, key],
    message: `${table}.${key}: ${message}`,
  });

  return [
    ...aliasIssues.map((issue) => describeIssue("aliases", issue)),
    ...bindingIssues.map((issue) => describeIssue("keybindings", issue)),
  ];
}

function describe(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

function findFieldIssues(
  field: ConfigurationField,
  written: unknown,
  preferences: Preferences,
): ConfigurationIssue[] {
  const accepted = encodedLeaves(field, preferences);
  const issue = ({ path, value }: ConfigurationUpdate) => ({
    path,
    message: `${path.join(".")} is ${describe(value)}. Expected ${field.expected}.`,
  });

  return leaves(written, field.key.split("."))
    .filter(({ path, value }) => {
      const match = accepted.get(JSON.stringify(path))?.value;

      return !(field.matches ?? isSameValue)(value, match);
    })
    .map(issue);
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
