// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCalendarPagerController } from "./calendarPagerController";
import { attachCalendarWheelPaging, normalizeWheelDelta } from "./calendarWheelPaging";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  for (const dispose of cleanups) dispose();
  cleanups.length = 0;
  document.body.replaceChildren();
  vi.useRealTimers();
});

const cleanups: (() => void)[] = [];

function setup(canNavigate = true, getSnap?: () => boolean) {
  const root = document.createElement("div");
  const track = document.createElement("div");
  const content = document.createElement("div");
  track.dataset.pagerTrack = "";
  Object.defineProperty(track, "clientWidth", { value: 900 });
  Object.defineProperty(root, "clientWidth", { value: 900 });
  Object.defineProperty(root, "clientHeight", { value: 600 });
  root.append(track, content);
  document.body.append(root);

  const onSwipe = vi.fn();
  const onNavigationStart = vi.fn();
  let pointerActive = false;
  const dispose = attachCalendarWheelPaging({
    root,
    pager: createCalendarPagerController(root),
    canNavigate: () => canNavigate,
    isPointerActive: () => pointerActive,
    onNavigationStart,
    onSwipe,
    getSnap,
  });
  cleanups.push(dispose.dispose);

  function wheel(options: WheelEventInit = {}) {
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...options });
    content.dispatchEvent(event);
    return event;
  }

  return {
    root,
    content,
    onSwipe,
    onNavigationStart,
    wheel,
    setPointerActive(value: boolean) {
      pointerActive = value;
    },
    dispose,
  };
}

describe("normalizeWheelDelta", () => {
  it("converts line and page deltas to pixels", () => {
    expect(normalizeWheelDelta(3, 1, 800)).toBe(48);
    expect(normalizeWheelDelta(1, 2, 800)).toBe(800);
    expect(normalizeWheelDelta(40, 0, 800)).toBe(40);
  });
});

describe("attachCalendarWheelPaging", () => {
  it("keeps trackpad momentum as continuous displacement", () => {
    const { wheel, onSwipe, onNavigationStart, root } = setup();

    const first = wheel({ deltaX: 120 });
    expect(first.defaultPrevented).toBe(true);
    expect(onNavigationStart).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(180);
    wheel({ deltaX: 18 });
    vi.advanceTimersByTime(500);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(root.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      "translate3d(-138px, 0px, 0px)",
    );
  });

  it("reads the snap preference live, without recreating the handler", () => {
    let snap = false;
    const { wheel, root } = setup(true, () => snap);

    wheel({ deltaX: 120 });
    vi.advanceTimersByTime(500);
    expect(root.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      "translate3d(-120px, 0px, 0px)",
    );

    snap = true;
    wheel({ deltaX: 40 });
    vi.advanceTimersByTime(500);
    expect(root.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe("");
  });

  it("supports horizontal wheels and Shift plus vertical wheel input", () => {
    const horizontal = setup();
    horizontal.wheel({ deltaX: 100 });
    vi.advanceTimersByTime(500);
    expect(horizontal.onSwipe).not.toHaveBeenCalled();

    const shifted = setup();
    const event = shifted.wheel({ deltaY: 3, deltaMode: 1, shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(500);
    expect(shifted.onSwipe).not.toHaveBeenCalled();
  });

  it("preserves vertical scroll and waits for diagonal intent", () => {
    const vertical = setup();
    const verticalEvent = vertical.wheel({ deltaY: 100 });
    expect(verticalEvent.defaultPrevented).toBe(false);
    vi.advanceTimersByTime(500);
    expect(vertical.onSwipe).not.toHaveBeenCalled();

    const diagonal = setup();
    diagonal.wheel({ deltaX: 12, deltaY: 12 });
    expect(diagonal.onNavigationStart).not.toHaveBeenCalled();
    diagonal.wheel({ deltaX: 30, deltaY: 0 });
    expect(diagonal.onNavigationStart).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(500);
    expect(diagonal.onSwipe).not.toHaveBeenCalled();
  });

  it("leaves nested horizontal scrollers in control until they reach an edge", () => {
    const { root, onNavigationStart } = setup();
    const scroller = document.createElement("div");
    const content = document.createElement("div");
    scroller.style.overflowX = "auto";
    Object.defineProperty(scroller, "scrollWidth", { value: 500 });
    Object.defineProperty(scroller, "clientWidth", { value: 100 });
    Object.defineProperty(scroller, "scrollLeft", { value: 50, writable: true });
    scroller.append(content);
    root.append(scroller);

    const nested = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 100 });
    content.dispatchEvent(nested);
    expect(nested.defaultPrevented).toBe(false);
    expect(onNavigationStart).not.toHaveBeenCalled();

    Object.defineProperty(scroller, "scrollLeft", { value: 400, writable: true });
    const atEdge = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 100 });
    content.dispatchEvent(atEdge);
    expect(atEdge.defaultPrevented).toBe(true);
    expect(onNavigationStart).toHaveBeenCalledOnce();
  });

  it("cancels while disabled or while a pointer gesture owns the surface", () => {
    const disabled = setup(false);
    expect(disabled.wheel({ deltaX: 120 }).defaultPrevented).toBe(false);
    vi.advanceTimersByTime(500);
    expect(disabled.onSwipe).not.toHaveBeenCalled();

    const pointer = setup();
    pointer.setPointerActive(true);
    expect(pointer.wheel({ deltaX: 120 }).defaultPrevented).toBe(false);
    vi.advanceTimersByTime(500);
    expect(pointer.onSwipe).not.toHaveBeenCalled();
  });

  it("does not consume modified zoom gestures", () => {
    const { wheel } = setup();
    expect(wheel({ deltaY: 100, ctrlKey: true }).defaultPrevented).toBe(false);
  });
});
