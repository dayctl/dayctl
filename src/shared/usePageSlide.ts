import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { isMotionEnabled, playMotion } from "./motion";

const OFFSET_PX = 12;

export function usePageSlide(
  element: RefObject<HTMLElement | null>,
  page: number,
  motionEnabled = isMotionEnabled(),
) {
  const previous = useRef(page);

  useLayoutEffect(() => {
    const direction = Math.sign(page - previous.current);
    previous.current = page;
    const target = element.current;

    if (!direction || !target || !motionEnabled) return;

    const animation = playMotion(
      target,
      [{ opacity: 0, translate: `${direction * OFFSET_PX}px 0` }, {}],
      "navigation",
      "enter",
    );
    if (!animation) return;

    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const cancelIfDisabled = () => {
      if (!isMotionEnabled()) animation.cancel();
    };
    preference?.addEventListener("change", cancelIfDisabled);

    return () => {
      preference?.removeEventListener("change", cancelIfDisabled);
      animation.cancel();
    };
  }, [element, motionEnabled, page]);
}
