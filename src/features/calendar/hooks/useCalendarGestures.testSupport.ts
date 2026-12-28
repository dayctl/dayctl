import { fireEvent, renderHook } from "@testing-library/react";
import { vi } from "vitest";
import type { CalendarDragHandler } from "../utils/calendarGesture.types";

import { useCalendarGestures } from "./useCalendarGestures";

export function setup(options: { longPressDrag?: boolean } = {}) {
  const container = document.createElement("div");
  const slot = document.createElement("div");
  const input = document.createElement("input");
  const event = document.createElement("button");
  const track = document.createElement("div");
  track.dataset.pagerTrack = "";

  slot.dataset.gesture = "slot";

  event.dataset.gesture = "event";
  event.dataset.draggable = "true";
  event.dataset.eventId = "event-1";
  event.dataset.date = "2026-12-05";

  container.append(track, slot, input, event);
  container.getBoundingClientRect = () => ({ left: 0, right: 1000 }) as DOMRect;
  document.body.append(container);

  const handlers = {
    onSwipe: vi.fn(),
    onNavigationStart: vi.fn(),
    onTap: vi.fn(),
    onLongPress: vi.fn(),
    onDrag: vi.fn<CalendarDragHandler>(),
    ...options,
  };

  renderHook(() => useCalendarGestures({ current: container }, handlers));

  const touch = (
    type: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel",
    x: number,
    y: number,
    target: Element = slot,
    pointerId = 1,
  ) =>
    fireEvent[type](target, {
      pointerType: "touch",
      pointerId,
      clientX: x,
      clientY: y,
    });

  const mouse = (
    type: "pointerDown" | "pointerMove" | "pointerUp",
    x: number,
    y: number,
    target: Element = event,
  ) =>
    fireEvent[type](target, {
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: x,
      clientY: y,
    });

  const pan = (
    type: "pointerDown" | "pointerMove" | "pointerUp",
    x: number,
    y: number,
    target: Element = event,
  ) =>
    fireEvent[type](target, {
      pointerType: "mouse",
      pointerId: 2,
      button: 1,
      clientX: x,
      clientY: y,
    });

  return { ...handlers, container, input, event, touch, mouse, pan };
}
