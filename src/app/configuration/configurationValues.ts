import type { ConfigurationField } from "./configurationSchema";
import type { Preferences } from "../preferences/preferenceDefaults";

export type ConfigurationData = Record<string, unknown>;

export interface ConfigurationUpdate {
  path: readonly string[];
  value: unknown;
}

export function isTable(value: unknown): value is ConfigurationData {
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

export function readPath(data: ConfigurationData, path: readonly string[]): unknown {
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

export function leaves(value: unknown, path: readonly string[]): ConfigurationUpdate[] {
  return isTable(value)
    ? Object.entries(value).flatMap(([key, entry]) => leaves(entry, [...path, key]))
    : [{ path, value }];
}

export function encodedLeaves(field: ConfigurationField, preferences: Preferences) {
  const value = preferences[field.preference];
  const encoded = field.encode ? field.encode(value as never) : value;

  return new Map(
    leaves(encoded, field.key.split(".")).map((leaf) => [JSON.stringify(leaf.path), leaf]),
  );
}
