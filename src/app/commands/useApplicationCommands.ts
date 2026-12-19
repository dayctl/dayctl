import { useCallback, useState } from "react";

import { shortcutRecording } from "../keyboard/recordingState";
import { useRegionCycle } from "../keyboard/useRegionCycle";
import { useKeymap } from "../keyboard/useKeymap";
import { useApplicationShortcuts } from "../keyboard/useApplicationShortcuts";
import type { CommandId } from "./command.types";
import { createCommandDeduper } from "./commandDeduper";
import { useNativeMenu } from "./useNativeMenu";

export function useApplicationCommands(run: (id: CommandId) => void) {
  const [accept] = useState(createCommandDeduper);

  const runOnce = useCallback(
    (id: CommandId) => {
      if (!shortcutRecording.active && accept(id)) {
        run(id);
      }
    },
    [accept, run],
  );

  const keymap = useKeymap();

  useApplicationShortcuts(runOnce, keymap.application);
  useRegionCycle();
  useNativeMenu(runOnce);

  return runOnce;
}
