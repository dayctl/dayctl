import { useEffect } from "react";
import type { RefObject } from "react";

interface UseEventPreviewDismissalOptions {
  disabledRef: RefObject<boolean>;
  releaseFocus: () => void;
  dismiss: () => void;
  clearOpenTimer: () => void;
  clearCloseTimer: () => void;
}

function isInsidePreview(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-event-hover-preview]") !== null;
}

export function useEventPreviewDismissal({
  disabledRef,
  releaseFocus,
  dismiss,
  clearOpenTimer,
  clearCloseTimer,
}: UseEventPreviewDismissalOptions) {
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!isInsidePreview(event.target)) dismiss();
    }

    function handleScroll(event: Event) {
      if (!isInsidePreview(event.target)) dismiss();
    }

    function handleKeyDown(event: KeyboardEvent) {
      releaseFocus();
      if (!event.isComposing && !["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
        dismiss();
      }
    }

    document.addEventListener("pointermove", releaseFocus, true);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("scroll", handleScroll, true);
    document.addEventListener("wheel", handleScroll, true);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);

    return () => {
      document.removeEventListener("pointermove", releaseFocus, true);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("wheel", handleScroll, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
      clearOpenTimer();
      clearCloseTimer();
    };
  }, [disabledRef, releaseFocus, dismiss, clearOpenTimer, clearCloseTimer]);
}
