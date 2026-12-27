import { isMotionEnabled, readMotion } from "../motion";

const TILT_FULL_STEP_PX = 16;
const TILT_REST_MS = 90;

export interface PointerPosition {
  x: number;
  y: number;
}

export interface DragDestination extends PointerPosition {
  width?: number;
  height?: number;
}

export interface DragOverlayOptions {
  source: HTMLElement;
  origin: PointerPosition;
  position: PointerPosition;
  element: HTMLElement;
  minimumHeight?: number;
}

export function createDragOverlay({
  source,
  origin,
  position,
  element,
  minimumHeight = 0,
}: DragOverlayOptions) {
  const bounds = source.getBoundingClientRect();
  const offsetX = origin.x - bounds.left;
  const offsetY = origin.y - bounds.top;
  let settled = false;
  let lastX = position.x;
  let leveling: number | undefined;

  document.querySelectorAll(".ds-drag-overlay").forEach((stale) => {
    stale.getAnimations?.().forEach((animation) => animation.cancel());
    stale.remove();
  });

  element.classList.add("ds-drag-overlay");
  element.setAttribute("aria-hidden", "true");
  element.inert = true;
  element.style.width = `${bounds.width}px`;
  element.style.height = `${Math.max(bounds.height, minimumHeight)}px`;
  element.style.setProperty("--drag-origin-x", `${offsetX}px`);
  element.style.setProperty("--drag-origin-y", `${offsetY}px`);

  function move(point: PointerPosition) {
    if (settled) return;
    element.style.translate = `${point.x - offsetX}px ${point.y - offsetY}px`;

    const lean = Math.max(-1, Math.min(1, (point.x - lastX) / TILT_FULL_STEP_PX));
    lastX = point.x;
    window.clearTimeout(leveling);

    if (lean) {
      element.style.setProperty("--drag-tilt", lean.toFixed(2));
      leveling = window.setTimeout(() => element.style.removeProperty("--drag-tilt"), TILT_REST_MS);
    }
  }

  move(position);
  document.body.append(element);

  function dispose() {
    settled = true;
    window.clearTimeout(leveling);
    element.getAnimations?.().forEach((animation) => animation.cancel());
    element.remove();
  }

  function finish(
    outcome: "drop" | "cancel",
    destination?: DragDestination,
    done: () => void = () => {},
  ) {
    if (settled) return;
    settled = true;
    window.clearTimeout(leveling);

    if (!isMotionEnabled() || !element.isConnected || typeof element.animate !== "function") {
      dispose();
      done();
      return;
    }

    const target =
      destination ??
      (outcome === "cancel" && source.isConnected ? source.getBoundingClientRect() : undefined);

    const animation = target
      ? element.animate(
          [
            {
              translate: element.style.translate,
              scale: getComputedStyle(element).scale,
              rotate: getComputedStyle(element).rotate,
              width: element.style.width,
              height: element.style.height,
            },
            {
              translate: `${target.x}px ${target.y}px`,
              scale: "1",
              rotate: "0deg",
              width: `${target.width ?? bounds.width}px`,
              height: `${target.height ?? bounds.height}px`,
              boxShadow: "none",
            },
          ],
          { ...readMotion("settle", outcome === "drop" ? "spring" : "standard"), fill: "forwards" },
        )
      : element.animate([{ opacity: 1 }, { opacity: 0 }], {
          ...readMotion("settle", "exit"),
          fill: "forwards",
        });

    animation.onfinish = animation.oncancel = () => {
      element.remove();
      done();
    };
  }

  return { move, finish, dispose };
}
