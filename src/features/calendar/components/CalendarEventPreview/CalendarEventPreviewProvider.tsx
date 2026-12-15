import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import { EventHoverPreview } from "../../../events/components/EventHoverPreview/EventHoverPreview";
import type { EventHoverPreviewTarget } from "../../../events/components/EventHoverPreview/EventHoverPreview";
import { useEventPreviewDismissal } from "./useEventPreviewDismissal";

import {
  EventPreviewContext,
  EventPreviewSuppressedContext,
} from "../../context/eventPreviewContext";

const OPEN_DELAY = 450;
const CLOSE_DELAY = 120;

interface CalendarEventPreviewProviderProps {
  children: ReactNode;
  disabled: boolean;
  resetKey: string;
  events: readonly CalendarEvent[];
}

function isValidAnchor(anchor: HTMLElement): boolean {
  const pager = anchor.closest<HTMLElement>(".calendar-pager");
  const rect = anchor.getBoundingClientRect();
  const viewport = pager?.getBoundingClientRect();
  const visible = pager
    ? viewport && viewport.width > 0
      ? rect.right > viewport.left && rect.left < viewport.right
      : anchor.closest("[data-pager-current]") !== null
    : true;

  return (
    anchor.isConnected &&
    !anchor.closest("[inert]") &&
    anchor.getClientRects().length > 0 &&
    visible
  );
}

export function CalendarEventPreviewProvider({
  children,
  disabled: blocked,
  resetKey,
  events,
}: CalendarEventPreviewProviderProps) {
  const suppressed = useContext(EventPreviewSuppressedContext);
  const disabled = blocked || suppressed;
  const [target, setTarget] = useState<EventHoverPreviewTarget | null>(null);

  const contextKey = JSON.stringify([disabled, resetKey]);
  const [trackedContextKey, setTrackedContextKey] = useState(contextKey);

  if (trackedContextKey !== contextKey) {
    setTrackedContextKey(contextKey);
    setTarget(null);
  }

  if (target && !events.includes(target.event)) {
    setTarget(null);
  }

  const candidateRef = useRef<EventHoverPreviewTarget | null>(null);

  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const disabledRef = useRef(disabled);
  const focusHeld = useRef(false);

  const clearOpenTimer = useCallback(() => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();

    candidateRef.current = null;
    setTarget(null);
  }, [clearOpenTimer, clearCloseTimer]);

  const request = useCallback(
    (next: EventHoverPreviewTarget, source: "pointer" | "focus" = "pointer") => {
      if (source === "focus" && focusHeld.current) return;

      if (disabled || !isValidAnchor(next.anchor)) {
        dismiss();
        return;
      }

      clearCloseTimer();

      if (
        candidateRef.current?.anchor === next.anchor &&
        candidateRef.current.event === next.event
      ) {
        return;
      }

      clearOpenTimer();
      setTarget(null);

      candidateRef.current = next;

      openTimer.current = window.setTimeout(() => {
        openTimer.current = null;

        if (candidateRef.current !== next || !isValidAnchor(next.anchor)) {
          dismiss();
          return;
        }

        setTarget(next);
      }, OPEN_DELAY);
    },
    [disabled, dismiss, clearOpenTimer, clearCloseTimer],
  );

  const leave = useCallback(() => {
    if (openTimer.current !== null) {
      dismiss();
      return;
    }

    closeTimer.current ??= window.setTimeout(dismiss, CLOSE_DELAY);
  }, [dismiss]);

  useLayoutEffect(() => {
    disabledRef.current = disabled;
    if (suppressed) focusHeld.current = true;
    clearOpenTimer();
    clearCloseTimer();
    candidateRef.current = null;
  }, [disabled, suppressed, resetKey, clearOpenTimer, clearCloseTimer]);

  const releaseFocus = useCallback(() => {
    if (!disabledRef.current) focusHeld.current = false;
  }, []);

  useEventPreviewDismissal({
    disabledRef,
    releaseFocus,
    dismiss,
    clearOpenTimer,
    clearCloseTimer,
  });

  const controller = useMemo(
    () => ({
      request,
      leave,
      dismiss,
    }),
    [request, leave, dismiss],
  );

  return (
    <EventPreviewContext.Provider value={controller}>
      {children}

      {!disabled && target && (
        <EventHoverPreview
          target={target}
          onDismiss={dismiss}
          onPointerEnter={clearCloseTimer}
          onPointerLeave={leave}
        />
      )}
    </EventPreviewContext.Provider>
  );
}
