import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createCalendarDragOverlay } from "./calendarDragOverlay";
import type { CalendarDragSession } from "./calendarGesture.types";

let root: HTMLElement;
const session = {
  eventId: "event",
  origin: { x: 10, y: 10 },
  position: { x: 20, y: 30 },
} as unknown as CalendarDragSession;

beforeEach(() => {
  document.documentElement.dataset.motion = "on";
  root = document.createElement("div");
  root.innerHTML =
    '<div class="time-grid__event" data-event-id="event"><span class="time-grid__event-title">Title</span></div>';
  document.body.append(root);
  document.elementFromPoint = () => root.firstElementChild;
});

afterEach(() => {
  document.body.innerHTML = "";
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

const overlays = () => document.querySelectorAll(".calendar-drag-overlay").length;

it("removes the overlay immediately when motion is off", () => {
  document.documentElement.dataset.motion = "off";
  const overlay = createCalendarDragOverlay(root, session);
  overlay?.finish("drop");
  expect(overlays()).toBe(0);
});

it("removes the overlay when its settling animation ends", () => {
  const animation = {} as Animation;
  Element.prototype.animate = vi.fn(() => animation);
  const overlay = createCalendarDragOverlay(root, session);
  overlay?.finish("cancel");
  expect(overlays()).toBe(1);
  animation.onfinish?.(new Event("finish") as AnimationPlaybackEvent);
  expect(overlays()).toBe(0);
});

it("replaces a lingering overlay when a new drag starts and disposes on unmount", () => {
  Element.prototype.animate = vi.fn(() => ({}) as Animation);
  createCalendarDragOverlay(root, session)?.finish("drop");
  const next = createCalendarDragOverlay(root, session);
  expect(overlays()).toBe(1);
  next?.dispose();
  expect(overlays()).toBe(0);
});
