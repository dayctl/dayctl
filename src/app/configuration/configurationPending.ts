import { CONFIGURATION_SCHEMA_VERSION } from "./configurationSchema";
import { patchConfiguration } from "./configurationValues";
import type { ConfigurationData, ConfigurationUpdate } from "./configurationValues";

const ADOPTED_WRITE_DELAY_MS = 5000;

function pathKey(path: readonly string[]): string {
  return JSON.stringify(path);
}

function hasSameValue(
  first: ConfigurationUpdate | undefined,
  second: ConfigurationUpdate,
): boolean {
  return first !== undefined && JSON.stringify(first.value) === JSON.stringify(second.value);
}

function isInside(path: readonly string[], parent: readonly string[]): boolean {
  return parent.every((segment, index) => path[index] === segment);
}

export function createPendingUpdates() {
  const updates = new Map<string, ConfigurationUpdate>();
  const adopted = new WeakMap<ConfigurationUpdate, number>();

  function set(update: ConfigurationUpdate) {
    updates.set(pathKey(update.path), update);
  }

  return {
    set,
    hasAny: () => updates.size > 0,
    list: () => [...updates.values()],
    clear: () => updates.clear(),
    ready: () => {
      const now = Date.now();

      return [...updates.values()].filter((update) => (adopted.get(update) ?? 0) <= now);
    },
    applyTo: (data: ConfigurationData | null) =>
      [...updates.values()].reduce<ConfigurationData | null>(
        (table, update) =>
          patchConfiguration(table ?? { schema_version: CONFIGURATION_SCHEMA_VERSION }, update),
        data,
      ),
    addMissing(candidates: readonly ConfigurationUpdate[]) {
      for (const update of candidates) {
        if (!updates.has(pathKey(update.path))) set(update);
      }
    },
    removeWritten(written: readonly ConfigurationUpdate[]) {
      for (const update of written) {
        const key = pathKey(update.path);

        if (updates.get(key) === update) updates.delete(key);
      }
    },
    adopt(shared: readonly ConfigurationUpdate[]) {
      for (const update of shared) {
        if (hasSameValue(updates.get(pathKey(update.path)), update)) continue;
        set(update);
        adopted.set(update, Date.now() + ADOPTED_WRITE_DELAY_MS);
      }
    },
    removeSaved(saved: readonly ConfigurationUpdate[]) {
      for (const update of saved) {
        const key = pathKey(update.path);

        if (hasSameValue(updates.get(key), update)) updates.delete(key);
      }
    },
    resetPath(path: readonly string[]) {
      const others = [...updates.values()].filter((update) => !isInside(update.path, path));

      updates.clear();
      [{ path, value: null }, ...others].forEach(set);
    },
  };
}
