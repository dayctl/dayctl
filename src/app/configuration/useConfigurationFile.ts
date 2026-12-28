import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  findStoredOverrides,
  keepUnchangedValues,
  readConfiguration,
} from "./configurationDocument";
import { useConfigurationEdits } from "./useConfigurationEdits";
import { createConfigurationQueue } from "./configurationQueue";
import { createPendingUpdates } from "./configurationPending";
import { pollWhileVisible } from "../../shared/pollWhileVisible";
import type {
  ConfigurationFileController,
  ConfigurationFileOptions,
  ConfigurationMessage,
  ConfigurationState,
} from "./configurationFile.types";
import { openWindowChannel } from "../../shared/windowChannel";
import type { WindowChannel } from "../../shared/windowChannel";
import { hasMigratedPreferences, markPreferencesMigrated } from "./configurationMigration";
import {
  tauriConfigurationFile,
  toConfigurationFault,
} from "../../platform/tauri/configurationFile";
import type { ConfigurationSnapshot } from "../../platform/tauri/configurationFile";
import { readStoredPreferences } from "../preferences/preferences";

const POLL_INTERVAL_MS = 2000;
const CHANNEL = "dayctl.configuration";

const INITIAL_STATE: ConfigurationState = {
  file: null,
  error: null,
  issues: [],
  recovered: false,
  unsaved: false,
};

export function useConfigurationFile({
  latest,
  apply,
}: ConfigurationFileOptions): ConfigurationFileController {
  const supported = tauriConfigurationFile.supported();
  const [state, setState] = useState(INITIAL_STATE);
  const snapshot = useRef<ConfigurationSnapshot | null>(null);
  const [pending] = useState(createPendingUpdates);
  const [{ enqueue, isActive, setActive }] = useState(createConfigurationQueue);
  const channel = useRef<WindowChannel<ConfigurationMessage> | null>(null);
  const failed = useRef(false);
  const [stored] = useState(readStoredPreferences);

  const shareChanges = useCallback(() => {
    if (pending.hasAny()) channel.current?.post({ type: "changed", updates: pending.list() });
  }, [pending]);

  const show = useCallback(() => {
    const current = snapshot.current;

    if (!current || !isActive()) return;

    const { file, error, recovered } = current;
    const unsaved = pending.hasAny();

    if (!current.data && error) {
      setState({ file, error, recovered, unsaved, issues: [] });
      return;
    }

    const { preferences, issues } = readConfiguration(pending.applyTo(current.data));

    setState({ file, error, recovered, unsaved, issues });
    apply(
      keepUnchangedValues(latest.current, { ...preferences, lastView: latest.current.lastView }),
    );
  }, [apply, isActive, latest, pending]);

  const fail = useCallback(
    (error: unknown) => {
      const fault = toConfigurationFault(error);

      failed.current = true;
      const unsaved = pending.hasAny();

      setState((current) =>
        current.error?.message === fault.message && current.unsaved === unsaved
          ? current
          : { ...current, error: fault, unsaved },
      );
    },
    [pending],
  );

  const writePending = useCallback(async () => {
    const batch = pending.ready();

    if (batch.length === 0) return;

    snapshot.current = await tauriConfigurationFile.write(batch);

    pending.removeWritten(batch);
    channel.current?.post({ type: "saved", updates: batch });

    show();
  }, [pending, show]);

  const load = useCallback(async () => {
    const next = await tauriConfigurationFile.read();
    const previous = snapshot.current;
    const migrating = !next.error && !hasMigratedPreferences();

    if (migrating) pending.addMissing(findStoredOverrides(next.data, stored));

    snapshot.current = next;

    if (next.text !== previous?.text || next.error?.message !== previous.error?.message) show();
    if (!next.error) await writePending();
    if (migrating) markPreferencesMigrated();

    if (failed.current) {
      failed.current = false;
      show();
    }
  }, [pending, show, stored, writePending]);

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
        pending.adopt(message.updates);
        return show();
      }

      if (message.type === "replaced") {
        pending.clear();
        return void reload();
      }

      void enqueue(async () => {
        snapshot.current = await tauriConfigurationFile.read();

        pending.removeSaved(message.updates);
        show();
      }).catch(fail);
    });

    channel.current = current;
    current.post({ type: "request" });

    return () => {
      channel.current = null;
      current.close();
    };
  }, [enqueue, fail, pending, reload, shareChanges, show, supported]);

  useEffect(() => {
    if (!supported) return;

    setActive(true);
    void reload();

    const stop = pollWhileVisible(() => void reload(), POLL_INTERVAL_MS);

    return () => {
      setActive(false);
      stop();
    };
  }, [reload, setActive, supported]);

  const edits = useConfigurationEdits({
    supported,
    pending,
    snapshot,
    channel,
    enqueue,
    show,
    setState,
    shareChanges,
    flush,
  });

  return useMemo(
    () => ({ ...state, ...edits, supported, reload }),
    [state, edits, supported, reload],
  );
}
