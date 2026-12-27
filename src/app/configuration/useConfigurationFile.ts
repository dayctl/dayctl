import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";

import {
  findStoredOverrides,
  getConfigurationDefaults,
  keepUnchangedValues,
  patchConfiguration,
  preferencesToUpdates,
  readConfiguration,
} from "./configurationDocument";
import type {
  ConfigurationData,
  ConfigurationIssue,
  ConfigurationUpdate,
} from "./configurationDocument";
import { openWindowChannel } from "../../shared/windowChannel";
import type { WindowChannel } from "../../shared/windowChannel";
import { CONFIGURATION_SCHEMA_VERSION } from "./configurationSchema";
import { hasMigratedPreferences, markPreferencesMigrated } from "./configurationMigration";
import {
  tauriConfigurationFile,
  toConfigurationFault,
} from "../../platform/tauri/configurationFile";
import type {
  ConfigurationFault,
  ConfigurationSnapshot,
} from "../../platform/tauri/configurationFile";
import { readStoredPreferences } from "../preferences/preferences";
import type { Preferences } from "../preferences/preferences";

const POLL_INTERVAL_MS = 2000;
const ADOPTED_WRITE_DELAY_MS = 5000;
const CHANNEL = "dayctl.configuration";

type ConfigurationMessage =
  | { type: "request" }
  | { type: "changed"; updates: readonly ConfigurationUpdate[] }
  | { type: "saved"; updates: readonly ConfigurationUpdate[] }
  | { type: "replaced" };

export interface ConfigurationState {
  file: string | null;
  error: ConfigurationFault | null;
  issues: readonly ConfigurationIssue[];
  recovered: boolean;
  unsaved: boolean;
}

export interface ConfigurationFileController extends ConfigurationState {
  supported: boolean;
  reload: () => Promise<void>;
  open: () => Promise<void>;
  reveal: () => Promise<void>;
  exportFile: () => Promise<void>;
  importText: (text: string) => Promise<void>;
  reset: () => Promise<void>;
  resetKey: (path: readonly string[]) => void;
  persist: (
    changed: readonly (keyof Preferences)[],
    previous: Preferences,
    next: Preferences,
  ) => void;
}

interface ConfigurationFileOptions {
  latest: RefObject<Preferences>;
  apply: (preferences: Preferences) => void;
}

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

export function useConfigurationFile({
  latest,
  apply,
}: ConfigurationFileOptions): ConfigurationFileController {
  const supported = tauriConfigurationFile.supported();
  const [state, setState] = useState<ConfigurationState>({
    file: null,
    error: null,
    issues: [],
    recovered: false,
    unsaved: false,
  });
  const snapshot = useRef<ConfigurationSnapshot | null>(null);
  const pending = useRef(new Map<string, ConfigurationUpdate>());
  const adopted = useRef(new WeakMap<ConfigurationUpdate, number>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const channel = useRef<WindowChannel<ConfigurationMessage> | null>(null);
  const active = useRef(false);
  const failed = useRef(false);
  const [stored] = useState(readStoredPreferences);

  const enqueue = useCallback((operation: () => Promise<void>): Promise<void> => {
    const result = queue.current.then(() => (active.current ? operation() : undefined));

    queue.current = result.catch(() => undefined);

    return result;
  }, []);

  const shareChanges = useCallback(() => {
    if (pending.current.size > 0) {
      channel.current?.post({ type: "changed", updates: [...pending.current.values()] });
    }
  }, []);

  const show = useCallback(() => {
    const current = snapshot.current;

    if (!current || !active.current) return;

    const { file, error, recovered } = current;
    const unsaved = pending.current.size > 0;

    if (!current.data && error) {
      setState({ file, error, recovered, unsaved, issues: [] });
      return;
    }

    const data = [...pending.current.values()].reduce<ConfigurationData | null>(
      (table, update) =>
        patchConfiguration(table ?? { schema_version: CONFIGURATION_SCHEMA_VERSION }, update),
      current.data,
    );
    const { preferences, issues } = readConfiguration(data);

    setState({ file, error, recovered, unsaved, issues });
    apply(
      keepUnchangedValues(latest.current, { ...preferences, lastView: latest.current.lastView }),
    );
  }, [apply, latest]);

  const fail = useCallback((error: unknown) => {
    const fault = toConfigurationFault(error);

    failed.current = true;
    const unsaved = pending.current.size > 0;

    setState((current) =>
      current.error?.message === fault.message && current.unsaved === unsaved
        ? current
        : { ...current, error: fault, unsaved },
    );
  }, []);

  const writePending = useCallback(async () => {
    const now = Date.now();
    const batch = [...pending.current].filter(
      ([, update]) => (adopted.current.get(update) ?? 0) <= now,
    );

    if (batch.length === 0) return;

    snapshot.current = await tauriConfigurationFile.write(batch.map(([, update]) => update));

    for (const [key, update] of batch) {
      if (pending.current.get(key) === update) pending.current.delete(key);
    }

    channel.current?.post({ type: "saved", updates: batch.map(([, update]) => update) });

    show();
  }, [show]);

  const load = useCallback(async () => {
    const next = await tauriConfigurationFile.read();
    const previous = snapshot.current;
    const migrating = !next.error && !hasMigratedPreferences();

    if (migrating) {
      for (const update of findStoredOverrides(next.data, stored)) {
        const key = pathKey(update.path);

        if (!pending.current.has(key)) pending.current.set(key, update);
      }
    }

    snapshot.current = next;

    if (next.text !== previous?.text || next.error?.message !== previous.error?.message) show();
    if (!next.error) await writePending();
    if (migrating) markPreferencesMigrated();

    if (failed.current) {
      failed.current = false;
      show();
    }
  }, [show, stored, writePending]);

  const reload = useCallback(
    () => (supported ? enqueue(load).catch(fail) : Promise.resolve()),
    [enqueue, fail, load, supported],
  );

  const flush = useCallback(() => {
    void enqueue(async () => {
      if (snapshot.current && !snapshot.current.error) await writePending();
    }).catch(fail);
  }, [enqueue, fail, writePending]);

  useEffect(() => {
    if (!supported) return;

    const current = openWindowChannel<ConfigurationMessage>(CHANNEL, (message) => {
      if (message.type === "request") return shareChanges();

      if (message.type === "changed") {
        for (const update of message.updates) {
          const key = pathKey(update.path);

          if (hasSameValue(pending.current.get(key), update)) continue;
          pending.current.set(key, update);
          adopted.current.set(update, Date.now() + ADOPTED_WRITE_DELAY_MS);
        }

        return show();
      }

      if (message.type === "replaced") {
        pending.current.clear();
        return void reload();
      }

      void enqueue(async () => {
        snapshot.current = await tauriConfigurationFile.read();

        for (const update of message.updates) {
          const key = pathKey(update.path);

          if (hasSameValue(pending.current.get(key), update)) pending.current.delete(key);
        }

        show();
      }).catch(fail);
    });

    channel.current = current;
    current.post({ type: "request" });

    return () => {
      channel.current = null;
      current.close();
    };
  }, [enqueue, fail, reload, shareChanges, show, supported]);

  useEffect(() => {
    if (!supported) return;

    const refresh = () => {
      if (document.visibilityState === "visible") void reload();
    };

    active.current = true;
    void reload();

    const poll = window.setInterval(refresh, POLL_INTERVAL_MS);

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      active.current = false;
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload, supported]);

  const persist = useCallback<ConfigurationFileController["persist"]>(
    (changed, previous, next) => {
      if (!supported) return;

      const defaults = getConfigurationDefaults(snapshot.current?.data ?? null);

      for (const update of preferencesToUpdates(changed, previous, next, defaults)) {
        pending.current.set(pathKey(update.path), update);
      }

      shareChanges();
      setState((current) => (current.unsaved ? current : { ...current, unsaved: true }));
      flush();
    },
    [flush, shareChanges, supported],
  );

  const resetKey = useCallback(
    (path: readonly string[]) => {
      const others = [...pending.current].filter(([, update]) => !isInside(update.path, path));

      pending.current = new Map([[pathKey(path), { path, value: null }], ...others]);
      shareChanges();
      show();
      flush();
    },
    [flush, shareChanges, show],
  );

  const replace = useCallback(
    (text: string | null) =>
      enqueue(async () => {
        const next = await tauriConfigurationFile.replace(text);

        pending.current.clear();
        snapshot.current = next;
        channel.current?.post({ type: "replaced" });
        show();
      }),
    [enqueue, show],
  );

  const reset = useCallback(() => replace(null), [replace]);
  const open = useCallback(() => tauriConfigurationFile.open(), []);
  const reveal = useCallback(() => tauriConfigurationFile.reveal(), []);
  const exportFile = useCallback(() => tauriConfigurationFile.exportCopy(), []);

  return useMemo(
    () => ({
      ...state,
      supported,
      reload,
      open,
      reveal,
      exportFile,
      importText: replace,
      reset,
      resetKey,
      persist,
    }),
    [state, supported, reload, open, reveal, exportFile, replace, reset, resetKey, persist],
  );
}
