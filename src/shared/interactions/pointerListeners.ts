interface PointerListeners {
  down: (event: PointerEvent) => void;
  move: (event: PointerEvent) => void;
  up: (event: PointerEvent) => void;
  cancel: (event: PointerEvent) => void;
  interrupt: () => void;
  escape: () => void;
  ownsEscape: () => boolean;
  ownsScroll: () => boolean;
  ownsContextMenu: () => boolean;
}

export function attachPointerListeners(root: HTMLElement, listeners: PointerListeners): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !listeners.ownsEscape()) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    listeners.escape();
  }

  function holdScrolling(event: TouchEvent) {
    if (listeners.ownsScroll() && event.cancelable) {
      event.preventDefault();
    }
  }

  function blockContextMenu(event: Event) {
    if (listeners.ownsContextMenu()) {
      event.preventDefault();
    }
  }

  window.addEventListener("pointerdown", listeners.down, { signal });
  window.addEventListener("pointermove", listeners.move, { signal });
  window.addEventListener("pointerup", listeners.up, { signal });
  window.addEventListener("pointercancel", listeners.cancel, { signal });
  window.addEventListener("lostpointercapture", listeners.cancel, { signal });
  window.addEventListener("blur", listeners.interrupt, { signal });
  window.addEventListener("resize", listeners.interrupt, { signal });
  window.addEventListener("keydown", handleKeyDown, { capture: true, signal });

  document.addEventListener("visibilitychange", listeners.interrupt, { signal });
  root.addEventListener("touchmove", holdScrolling, { passive: false, signal });
  root.addEventListener("contextmenu", blockContextMenu, { signal });

  return () => controller.abort();
}
