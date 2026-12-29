import type { KeyboardEvent } from "react";
import { useResizeSession } from "./useResizeSession";
import type { ResizeOptions } from "./useResizeSession";

interface ResizeHandleProps extends ResizeOptions {
  label: string;
  controls?: string;
  className: string;
}

export function ResizeHandle({
  label,
  controls,
  className,
  shellRef,
  width,
  limits,
  property,
  edge = "end",
  disabled,
  onResize,
  onResizingChange,
}: ResizeHandleProps) {
  const session = useResizeSession({
    shellRef,
    width,
    limits,
    property,
    edge,
    disabled,
    onResize,
    onResizingChange,
  });

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || session.isActive()) {
      return;
    }

    const step = edge === "end" ? limits.step : -limits.step;
    let next: number;

    switch (event.key) {
      case "ArrowLeft":
        next = width - step;
        break;

      case "ArrowRight":
        next = width + step;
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
      {...session.handlers}
      onDoubleClick={() => {
        if (!disabled) {
          onResize(limits.default);
        }
      }}
      onKeyDown={handleKeyDown}
    />
  );
}
