import { useLayoutEffect } from "react";
import type { RefObject } from "react";

import { afterNextPaint } from "../../shared/afterNextPaint";

export function useSkippedByTab(ref: RefObject<HTMLElement | null>, skipped: boolean) {
  useLayoutEffect(() => {
    const pane = ref.current;
    if (!pane || !skipped) return;

    let cancel = () => {};

    function skip(event: KeyboardEvent) {
      if (event.key !== "Tab" || !pane) return;
      cancel();
      pane.inert = true;
      cancel = afterNextPaint(() => {
        pane.inert = false;
      });
    }

    window.addEventListener("keydown", skip, true);

    return () => {
      window.removeEventListener("keydown", skip, true);
      cancel();
      pane.inert = false;
    };
  }, [ref, skipped]);
}
