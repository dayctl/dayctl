import { useEffect, useRef, useState } from "react";

import { KEYMAP_TARGET_EVENT } from "../components/SettingsKeyboard/keymapEdits";
import { revealSettingsTarget } from "../search/revealSettingsTarget";
import type { SettingsSearchResult } from "../search/settingsSearch.types";

export function useSettingsTarget() {
  const targetId = useRef<string | null>(null);
  const keymapTarget = useRef<SettingsSearchResult["keymap"]>(undefined);
  const [targetRequest, setTargetRequest] = useState(0);

  useEffect(() => {
    const keymap = keymapTarget.current;
    if (keymap) {
      keymapTarget.current = undefined;
      window.dispatchEvent(new CustomEvent(KEYMAP_TARGET_EVENT, { detail: keymap }));
      return;
    }
    const id = targetId.current;
    if (!id) return;
    targetId.current = null;
    const target = document.getElementById(id);
    if (!target) return;
    return revealSettingsTarget(target);
  }, [targetRequest]);

  return (result: SettingsSearchResult) => {
    keymapTarget.current = result.keymap;
    targetId.current = result.keymap ? null : result.id;
    setTargetRequest((request) => request + 1);
  };
}
