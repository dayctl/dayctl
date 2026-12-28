import { useCallback, useMemo } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";

import { tauriConfigurationFile } from "../../platform/tauri/configurationFile";
import type { ConfigurationSnapshot } from "../../platform/tauri/configurationFile";
import type { WindowChannel } from "../../shared/windowChannel";
import { getConfigurationDefaults, preferencesToUpdates } from "./configurationDocument";
import type {
  ConfigurationFileController,
  ConfigurationMessage,
  ConfigurationState,
} from "./configurationFile.types";
import type { createPendingUpdates } from "./configurationPending";

const FILE_ACTIONS = {
  open: () => tauriConfigurationFile.open(),
  reveal: () => tauriConfigurationFile.reveal(),
  exportFile: () => tauriConfigurationFile.exportCopy(),
};

interface ConfigurationEditsOptions {
  supported: boolean;
  pending: ReturnType<typeof createPendingUpdates>;
  snapshot: RefObject<ConfigurationSnapshot | null>;
  channel: RefObject<WindowChannel<ConfigurationMessage> | null>;
  enqueue: (operation: () => Promise<void>) => Promise<void>;
  show: () => void;
  setState: Dispatch<SetStateAction<ConfigurationState>>;
  shareChanges: () => void;
  flush: () => void;
}

export function useConfigurationEdits({
  supported,
  pending,
  snapshot,
  channel,
  enqueue,
  show,
  setState,
  shareChanges,
  flush,
}: ConfigurationEditsOptions) {
  const persist = useCallback<ConfigurationFileController["persist"]>(
    (changed, previous, next) => {
      if (!supported) return;

      const defaults = getConfigurationDefaults(snapshot.current?.data ?? null);

      for (const update of preferencesToUpdates(changed, previous, next, defaults)) {
        pending.set(update);
      }

      shareChanges();
      setState((current) => (current.unsaved ? current : { ...current, unsaved: true }));
      flush();
    },
    [flush, pending, setState, shareChanges, snapshot, supported],
  );

  const resetKey = useCallback(
    (path: readonly string[]) => {
      pending.resetPath(path);
      shareChanges();
      show();
      flush();
    },
    [flush, pending, shareChanges, show],
  );

  const replace = useCallback(
    (text: string | null) =>
      enqueue(async () => {
        const next = await tauriConfigurationFile.replace(text);

        pending.clear();
        snapshot.current = next;
        channel.current?.post({ type: "replaced" });
        show();
      }),
    [channel, enqueue, pending, show, snapshot],
  );

  const reset = useCallback(() => replace(null), [replace]);

  return useMemo(
    () => ({ ...FILE_ACTIONS, persist, resetKey, importText: replace, reset }),
    [persist, resetKey, replace, reset],
  );
}
