import { useLayoutEffect, useRef, useCallback } from "react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { clampPanelWidth } from "./resizeLimits";
import type { PanelWidthLimits } from "./resizeLimits";

interface ResizeHandleProps {
  label: string;
  controls?: string;
  className: string;
  shellRef: RefObject<HTMLDivElement | null>;
  width: number;
  limits: PanelWidthLimits;
  property: string;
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

export function ResizeHandle({
  label,
  controls,
  className,
  shellRef,
  width,
  limits,
  property,
  disabled,
  onResize,
  onResizingChange,
}: ResizeHandleProps) {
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
      session.startWidth + event.clientX - session.startX,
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

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || sessionRef.current) {
      return;
    }

    let next: number;

    switch (event.key) {
      case "ArrowLeft":
        next = width - limits.step;
        break;

      case "ArrowRight":
        next = width + limits.step;
        break;

      case "Home":
        next = limits.min;
        break;

      case "End":
        next = limits.max;
        break;

      default:
        return;
    }

    event.preventDefault();
    onResize(next);
  }

  return (
    <div
      className={className}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-controls={controls}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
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

        session.currentWidth = clampPanelWidth(
          session.startWidth + event.clientX - session.startX,
          limits,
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
          onResize(limits.default);
        }
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
