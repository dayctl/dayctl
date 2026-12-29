import { useEffect } from "react";

import { HIDDEN } from "./regions";

const REGIONS = "[data-keyboard-region]";
const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function useRegionCycle() {
  useEffect(() => {
    const remembered = new WeakMap<Element, HTMLElement>();

    function remember(event: FocusEvent) {
      const target = event.target;

      if (target instanceof HTMLElement) {
        const region = target.closest(REGIONS);

        if (region && region !== target) remembered.set(region, target);
      }
    }

    function cycle(event: KeyboardEvent) {
      if (
        event.key !== "F6" ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')
      ) {
        return;
      }

      const regions = [...document.querySelectorAll<HTMLElement>(REGIONS)].filter(
        (region) => !region.closest(HIDDEN) && getComputedStyle(region).display !== "none",
      );

      if (regions.length === 0) return;

      const innermost = document.activeElement?.closest<HTMLElement>(REGIONS);
      const current = innermost ? regions.indexOf(innermost) : -1;
      const step = event.shiftKey ? -1 : 1;
      const next = regions[(current + step + regions.length) % regions.length];
      const saved = remembered.get(next);

      event.preventDefault();

      for (const target of [saved, ...next.querySelectorAll<HTMLElement>(FOCUSABLE), next]) {
        if (!target?.isConnected || target.matches(":disabled")) continue;
        if (target === next && !next.hasAttribute("tabindex")) next.tabIndex = -1;

        target.focus();

        if (document.activeElement === target) break;
      }
    }

    document.addEventListener("focusin", remember);
    window.addEventListener("keydown", cycle);

    return () => {
      document.removeEventListener("focusin", remember);
      window.removeEventListener("keydown", cycle);
    };
  }, []);
}
