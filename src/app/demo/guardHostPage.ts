import { postToHost } from "./demoMessages";

export function guardHostPage(): void {
  if (window.parent === window) return;

  keepHostScroll("focus");
  keepHostScroll("scrollIntoView");

  let used = false;

  window.addEventListener(
    "pointerdown",
    () => {
      used = true;
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      used = true;
      if (event.key !== "Escape" || !event.shiftKey) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      postToHost({ type: "dayctl-demo:leave" });
    },
    true,
  );
  window.addEventListener("blur", () => {
    used = false;
  });
  window.addEventListener(
    "wheel",
    (event) => {
      if (used || event.ctrlKey) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      postToHost({ type: "dayctl-demo:scroll", left: event.deltaX, top: event.deltaY });
    },
    { capture: true, passive: false },
  );
}

function keepHostScroll(method: "focus" | "scrollIntoView"): void {
  const prototype = method === "focus" ? HTMLElement.prototype : Element.prototype;
  const original = Reflect.get(prototype, method) as (...args: unknown[]) => void;

  Object.defineProperty(prototype, method, {
    configurable: true,
    writable: true,
    value(this: HTMLElement, ...args: unknown[]) {
      const { scrollX: left, scrollY: top } = window.parent;
      const cancelSmoothScroll = () => window.parent.scrollTo({ left, top, behavior: "instant" });

      original.apply(this, args);
      cancelSmoothScroll();
    },
  });
}
