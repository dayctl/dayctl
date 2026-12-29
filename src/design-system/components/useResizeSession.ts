import { useCallback, useLayoutEffect, useRef } from "react";
import type { PointerEvent, RefObject } from "react";
import { clampPanelWidth } from "./resizeLimits";
import type { PanelWidthLimits } from "./resizeLimits";

export interface ResizeOptions {
  shellRef: RefObject<HTMLDivElement | null>;
  width: number;
  limits: PanelWidthLimits;
  property: string;
  edge?: "start" | "end";
  disabled?: boolean;
  onResize: (width: number) => void;
  onResizingChange?: (resizing: boolean) => void;
}

interface ResizeSession {
  pointerId: number;
  startX: number;
  startWidth: number;
  currentWidth: number;
  property: string;
  appliedWidth: number;
  frame: number | null;
  element: HTMLDivElement;
}

function applyResizeWidth(session: ResizeSession, shell: HTMLDivElement | null, width: number) {
  if (session.appliedWidth === width) return;

  shell?.style.setProperty(session.property, `${width}px`);
  session.element.setAttribute("aria-valuenow", String(width));
  session.appliedWidth = width;
}

export function useResizeSession({
  shellRef,
  width,
  limits,
  property,
  edge = "end",
  disabled,
  onResize,
  onResizingChange,
}: ResizeOptions) {
  const sessionRef = useRef<ResizeSession | null>(null);

  const finish = useCallback(
    (commit: boolean) => {
      const session = sessionRef.current;

      if (!session) return;

      sessionRef.current = null;

      if (session.frame !== null) {
        cancelAnimationFrame(session.frame);
        session.frame = null;
      }

      const nextWidth = commit ? session.currentWidth : session.startWidth;

      applyResizeWidth(session, shellRef.current, nextWidth);

      shellRef.current?.removeAttribute("data-sidebar-resizing");

      if (session.element.hasPointerCapture(session.pointerId)) {
        session.element.releasePointerCapture(session.pointerId);
      }

      onResizingChange?.(false);

      if (commit && nextWidth !== session.startWidth) {
        onResize(nextWidth);
      }
    },
    [shellRef, onResize, onResizingChange],
  );

  useLayoutEffect(() => {
    if (disabled) {
      finish(false);
    }
  }, [disabled, finish]);

  useLayoutEffect(() => {
    function cancel() {
      finish(false);
    }

    function handleVisibility() {
      if (document.hidden) {
        cancel();
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || !sessionRef.current) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    }

    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    window.addEventListener("keydown", handleKeyDown, true);

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("keydown", handleKeyDown, true);

      document.removeEventListener("visibilitychange", handleVisibility);

      cancel();
    };
  }, [finish]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || !event.isPrimary || sessionRef.current) {
      return;
    }

    event.preventDefault();

    sessionRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: width,
      currentWidth: width,
      property,
      appliedWidth: width,
      frame: null,
      element: event.currentTarget,
    };

    event.currentTarget.setPointerCapture(event.pointerId);

    shellRef.current?.setAttribute("data-sidebar-resizing", "true");
    onResizingChange?.(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const session = sessionRef.current;

    if (!session || session.pointerId !== event.pointerId) {
      return;
    }

    session.currentWidth = clampPanelWidth(
      session.startWidth + (event.clientX - session.startX) * (edge === "end" ? 1 : -1),
      limits,
    );

    if (session.frame !== null) return;
    if (session.currentWidth === session.appliedWidth) return;

    session.frame = requestAnimationFrame(() => {
      session.frame = null;

      if (sessionRef.current !== session) return;

      applyResizeWidth(session, shellRef.current, session.currentWidth);
    });
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const session = sessionRef.current;

    if (!session || session.pointerId !== event.pointerId) return;

    session.currentWidth = clampPanelWidth(
      session.startWidth + (event.clientX - session.startX) * (edge === "end" ? 1 : -1),
      limits,
    );
    finish(true);
  }

  function handlePointerLoss(event: PointerEvent<HTMLDivElement>) {
    if (sessionRef.current?.pointerId === event.pointerId) finish(false);
  }

  return {
    isActive: () => sessionRef.current !== null,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerLoss,
      onLostPointerCapture: handlePointerLoss,
    },
  };
}
