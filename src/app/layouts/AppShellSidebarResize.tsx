import { useLayoutEffect, useRef, useCallback } from "react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";

import { clampSidebarWidth, SIDEBAR_WIDTH } from "./sidebarLayout";

interface AppShellSidebarResizeProps {
  shellRef: RefObject<HTMLDivElement | null>;
  width: number;
  disabled?: boolean;
  onResize: (width: number) => void;
  onResizingChange?: (resizing: boolean) => void;
}

interface ResizeSession {
  pointerId: number;
  startX: number;
  startWidth: number;
  currentWidth: number;
  appliedWidth: number;
  frame: number | null;
  element: HTMLDivElement;
}

function applyResizeWidth(session: ResizeSession, shell: HTMLDivElement | null, width: number) {
  if (session.appliedWidth === width) return;

  shell?.style.setProperty("--sidebar-width", `${width}px`);
  session.element.setAttribute("aria-valuenow", String(width));
  session.appliedWidth = width;
}

export function AppShellSidebarResize({
  shellRef,
  width,
  disabled,
  onResize,
  onResizingChange,
}: AppShellSidebarResizeProps) {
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

    session.currentWidth = clampSidebarWidth(session.startWidth + event.clientX - session.startX);

    if (session.frame !== null) return;
    if (session.currentWidth === session.appliedWidth) return;

    session.frame = requestAnimationFrame(() => {
      session.frame = null;

      if (sessionRef.current !== session) return;

      applyResizeWidth(session, shellRef.current, session.currentWidth);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || sessionRef.current) {
      return;
    }

    let next: number;

    switch (event.key) {
      case "ArrowLeft":
        next = width - SIDEBAR_WIDTH.step;
        break;

      case "ArrowRight":
        next = width + SIDEBAR_WIDTH.step;
        break;

      case "Home":
        next = SIDEBAR_WIDTH.min;
        break;

      case "End":
        next = SIDEBAR_WIDTH.max;
        break;

      default:
        return;
    }

    event.preventDefault();
    onResize(next);
  }

  return (
    <div
      className="app-shell__sidebar-resize"
      role="separator"
      aria-label="Resize sidebar"
      aria-orientation="vertical"
      aria-controls="app-sidebar"
      aria-valuemin={SIDEBAR_WIDTH.min}
      aria-valuemax={SIDEBAR_WIDTH.max}
      aria-valuenow={width}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      data-keyboard-ignore
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => {
        const session = sessionRef.current;

        if (!session || session.pointerId !== event.pointerId) {
          return;
        }

        session.currentWidth = clampSidebarWidth(
          session.startWidth + event.clientX - session.startX,
        );

        finish(true);
      }}
      onPointerCancel={(event) => {
        if (sessionRef.current?.pointerId === event.pointerId) {
          finish(false);
        }
      }}
      onLostPointerCapture={(event) => {
        if (sessionRef.current?.pointerId === event.pointerId) {
          finish(false);
        }
      }}
      onDoubleClick={() => {
        if (!disabled) {
          onResize(SIDEBAR_WIDTH.default);
        }
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
