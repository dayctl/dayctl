import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { isTextTarget } from "../keyboard/keyboardTargets";
import { focusMain } from "../keyboard/regions";

const HIDDEN_PANE = '.workspace-pane[data-active="false"]';

export function usePaneFocus(ref: RefObject<HTMLElement | null>, active: boolean) {
  const left = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const pane = ref.current;
    if (!pane) return;

    if (!active) {
      pane.addEventListener("focusin", focusMain);
      return () => pane.removeEventListener("focusin", focusMain);
    }

    if (document.activeElement?.closest(HIDDEN_PANE)) {
      if (left.current?.isConnected) left.current.focus({ preventScroll: true });
      else if (pane.closest("#main-content")) focusMain();
    }

    return () => {
      const focused = document.activeElement;
      const returns =
        focused instanceof HTMLElement && pane.contains(focused) && !isTextTarget(focused);
      left.current = returns ? focused : null;
    };
  }, [ref, active]);
}
