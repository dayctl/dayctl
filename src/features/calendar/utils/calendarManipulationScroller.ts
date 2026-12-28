import type { RefObject } from "react";

import type { EventAnchorPoint } from "../../events/eventOverlay.types";
import { getAutoScrollDistance, getAutoScrollStep } from "./timeGridDrag";

function getPageLeft(root: HTMLElement | null) {
  return root?.querySelector("[data-pager-current]")?.getBoundingClientRect().left ?? 0;
}

function getStep(container: HTMLElement, { x, y }: EventAnchorPoint) {
  const { left, right, top, bottom } = container.getBoundingClientRect();
  if (x < left || x > right) return null;

  const header = container.querySelector<HTMLElement>(".time-grid__header");

  return getAutoScrollStep(y, top + (header?.offsetHeight ?? 0), bottom);
}

export function createManipulationScroller() {
  let frame = 0;
  let time = 0;
  let remainder = 0;
  let top = 0;
  let left = 0;

  function start(
    rootRef: RefObject<HTMLElement | null>,
    point: RefObject<EventAnchorPoint>,
    onScroll: () => void,
  ) {
    function advance(now: number) {
      const container = rootRef.current?.querySelector<HTMLElement>(".time-grid__scroll");
      const step = container ? getStep(container, point.current) : null;
      const elapsed = time ? now - time : 0;

      time = now;

      if (container && step) {
        const next = getAutoScrollDistance(step, elapsed, remainder);

        remainder = next.remainder;
        container.scrollTop += next.distance;
      } else if (step !== null) {
        remainder = 0;
      }

      const nextTop = container?.scrollTop ?? 0;
      const nextLeft = getPageLeft(rootRef.current);

      if (nextTop !== top || nextLeft !== left) {
        top = nextTop;
        left = nextLeft;
        onScroll();
      }

      frame = requestAnimationFrame(advance);
    }

    time = 0;
    remainder = 0;
    top = 0;
    left = getPageLeft(rootRef.current);
    onScroll();
    frame = requestAnimationFrame(advance);
  }

  return { start, stop: () => cancelAnimationFrame(frame) };
}
