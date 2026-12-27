import { useCallback, useState } from "react";

import { shortcutRecording } from "../keyboard/recordingState";
import { useRegionCycle } from "../keyboard/useRegionCycle";
import { useKeymap } from "../keyboard/useKeymap";
import { useApplicationShortcuts } from "../keyboard/useApplicationShortcuts";
import type { CommandId } from "./command.types";
import { createCommandDeduper } from "./commandDeduper";
import { useNativeMenu } from "./useNativeMenu";

export function useApplicationCommands(
  run: (id: CommandId, count?: number, argument?: string) => void,
  dismiss?: (id: CommandId) => boolean,
) {
  const [accept] = useState(createCommandDeduper);

  const accepts = useCallback((id: CommandId) => !shortcutRecording.active && accept(id), [accept]);
  const runOnce = useCallback(
    (id: CommandId, count?: number, argument?: string) => {
      if (accepts(id)) run(id, count, argument);
    },
    [accepts, run],
  );
  const toggle = useCallback(
    (id: CommandId) => {
      if (accepts(id) && !dismiss?.(id)) run(id);
    },
    [accepts, dismiss, run],
  );

  const keymap = useKeymap();

  useApplicationShortcuts(toggle, keymap.application);
  useRegionCycle();
  useNativeMenu(toggle);

  return runOnce;
}
