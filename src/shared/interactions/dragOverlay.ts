import { isMotionEnabled } from "../motion";

export interface PointerPosition {
  x: number;
  y: number;
}

export interface DragOverlayOptions {
  source: HTMLElement;
  origin: PointerPosition;
  position: PointerPosition;
  element: HTMLElement;
}

function duration() {
  const token = getComputedStyle(document.documentElement).getPropertyValue(
    "--motion-duration-settle",
  );

  return Number.parseFloat(token) || 220;
}

export function createDragOverlay({ source, origin, position, element }: DragOverlayOptions) {
  const bounds = source.getBoundingClientRect();
  const offsetX = origin.x - bounds.left;
  const offsetY = origin.y - bounds.top;
  let settled = false;

  document.querySelectorAll(".ds-drag-overlay").forEach((stale) => {
    stale.getAnimations?.().forEach((animation) => animation.cancel());
    stale.remove();
  });

  element.classList.add("ds-drag-overlay");
  element.setAttribute("aria-hidden", "true");
  element.inert = true;
  element.style.width = `${bounds.width}px`;
  element.style.height = `${bounds.height}px`;
  element.style.setProperty("--drag-origin-x", `${offsetX}px`);
  element.style.setProperty("--drag-origin-y", `${offsetY}px`);

  function move(point: PointerPosition) {
    if (settled) return;
    element.style.translate = `${point.x - offsetX}px ${point.y - offsetY}px`;
  }

  move(position);
  document.body.append(element);

  function dispose() {
    settled = true;
    element.getAnimations?.().forEach((animation) => animation.cancel());
    element.remove();
  }

  function finish(
    outcome: "drop" | "cancel",
    destination?: PointerPosition,
    done: () => void = () => {},
  ) {
    if (settled) return;
    settled = true;

    if (!isMotionEnabled() || !element.isConnected || typeof element.animate !== "function") {
      dispose();
      done();
      return;
    }

    const target =
      destination ?? (outcome === "cancel" ? { x: bounds.left, y: bounds.top } : undefined);

    const animation = target
      ? element.animate(
          [
            { translate: element.style.translate, scale: getComputedStyle(element).scale },
            { translate: `${target.x}px ${target.y}px`, scale: "1" },
          ],
          { duration: duration(), easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" },
        )
      : element.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: duration(),
          easing: "ease-out",
          fill: "forwards",
        });

    animation.onfinish = animation.oncancel = () => {
      element.remove();
      done();
    };
  }

  return { move, finish, dispose };
}
