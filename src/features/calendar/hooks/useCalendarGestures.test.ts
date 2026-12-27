import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarDragHandler } from "../utils/calendarGesture.types";
import { EDGE_PAGING } from "../utils/calendarEdgePaging";
import { LONG_PRESS_MS, useCalendarGestures } from "./useCalendarGestures";
import { CALENDAR_GESTURE } from "../utils/calendarGestureConfig";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.runAllTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

function setup(options: { longPressDrag?: boolean } = {}) {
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

describe("useCalendarGestures", () => {
  it.each([80, 280])("keeps swipe displacement at %i without snapping", (end) => {
    const { touch, onSwipe, onTap, container } = setup();

    touch("pointerDown", 180, 300);
    touch("pointerMove", (180 + end) / 2, 302);
    touch("pointerUp", end, 304);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      `translate3d(${end - 180}px, 0px, 0px)`,
    );
    expect(onTap).not.toHaveBeenCalled();
  });

  it("rejects vertical scrolling", () => {
    const { touch, onSwipe, onTap, onLongPress } = setup();

    touch("pointerDown", 180, 300);
    touch("pointerMove", 185, 260);
    touch("pointerUp", 60, 100);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("pans with the middle mouse button without starting an event drag", () => {
    const { pan, onSwipe, onDrag, onNavigationStart, container } = setup();

    pan("pointerDown", 300, 200);
    pan("pointerMove", 150, 203);
    pan("pointerUp", 150, 203);

    expect(onSwipe).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      "translate3d(-150px, 0px, 0px)",
    );
    expect(onDrag).not.toHaveBeenCalled();
    expect(onNavigationStart).toHaveBeenCalledOnce();
  });

  it("pages from horizontal wheel input and Shift plus vertical wheel input", () => {
    const first = setup();
    const horizontal = new WheelEvent("wheel", { deltaX: 120, bubbles: true, cancelable: true });
    first.container.dispatchEvent(horizontal);
    expect(horizontal.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(500);
    expect(first.onSwipe).not.toHaveBeenCalled();
    expect(first.container.querySelector<HTMLElement>("[data-pager-track]")?.style.transform).toBe(
      "translate3d(-120px, 0px, 0px)",
    );

    const shifted = setup();
    const vertical = new WheelEvent("wheel", {
      deltaY: 3,
      deltaMode: 1,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    shifted.container.dispatchEvent(vertical);
    expect(vertical.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(500);
    expect(shifted.onSwipe).not.toHaveBeenCalled();
    expect(
      shifted.container.querySelector<HTMLElement>("[data-pager-track]")?.style.transform,
    ).toBe("translate3d(-48px, 0px, 0px)");
  });

  it("includes the final pointer-up displacement when it crosses a period", () => {
    const { touch, onSwipe, container } = setup();
    const track = container.querySelector<HTMLElement>("[data-pager-track]")!;
    Object.defineProperty(track, "clientWidth", { value: 900 });
    Object.defineProperty(container, "clientWidth", { value: 900 });

    touch("pointerDown", 600, 300);
    touch("pointerMove", 350, 302);
    touch("pointerUp", 250, 304);

    expect(onSwipe.mock.calls).toEqual([[1, 1]]);
    expect(track.style.transform).toBe("translate3d(-50px, 0px, 0px)");
  });

  it("leaves vertical wheel scrolling untouched", () => {
    const { container, onSwipe } = setup();
    const event = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
    container.dispatchEvent(event);
    vi.advanceTimersByTime(500);

    expect(event.defaultPrevented).toBe(false);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("does not pan or navigate when paging is disabled", () => {
    const container = document.createElement("div");
    const slot = document.createElement("div");
    const onSwipe = vi.fn();
    slot.dataset.gesture = "slot";
    container.append(slot);
    document.body.append(container);
    renderHook(() =>
      useCalendarGestures(
        { current: container },
        { onSwipe, navigationEnabled: false, onTap: vi.fn(), onLongPress: vi.fn() },
      ),
    );

    fireEvent.pointerDown(slot, {
      pointerType: "mouse",
      pointerId: 1,
      button: 1,
      clientX: 300,
      clientY: 200,
    });
    fireEvent.pointerMove(slot, {
      pointerType: "mouse",
      pointerId: 1,
      button: 1,
      clientX: 100,
      clientY: 200,
    });
    fireEvent.pointerUp(slot, {
      pointerType: "mouse",
      pointerId: 1,
      button: 1,
      clientX: 100,
      clientY: 200,
    });

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("cancels on pointer cancel, a second finger, edges and fields", () => {
    const { touch, onSwipe, input } = setup();

    touch("pointerDown", 180, 300);
    touch("pointerMove", 120, 300);
    touch("pointerCancel", 60, 300);
    touch("pointerUp", 60, 300);

    touch("pointerDown", 180, 300);
    touch("pointerDown", 220, 300, undefined, 2);
    touch("pointerUp", 60, 300);
    touch("pointerUp", 220, 300, undefined, 2);

    touch("pointerDown", 5, 300);
    touch("pointerMove", 200, 300);
    touch("pointerUp", 200, 300);

    touch("pointerDown", 180, 300, input);
    touch("pointerUp", 60, 300, input);

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("separates tap from long press and cancels a moved long press", () => {
    const { touch, onTap, onLongPress } = setup();

    touch("pointerDown", 180, 300);
    touch("pointerUp", 180, 300);
    expect(onTap).toHaveBeenCalledTimes(1);

    touch("pointerDown", 180, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    touch("pointerUp", 180, 300);
    expect(onLongPress).toHaveBeenCalledTimes(1);

    touch("pointerDown", 180, 300);
    touch("pointerMove", 180, 330);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    touch("pointerUp", 180, 330);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("starts a desktop drag after crossing the movement threshold", () => {
    const { mouse, onDrag, onSwipe } = setup();

    mouse("pointerDown", 180, 300);
    mouse("pointerMove", 182, 302);

    expect(onDrag).not.toHaveBeenCalled();

    mouse("pointerMove", 180, 320);
    mouse("pointerMove", 200, 350);
    mouse("pointerUp", 200, 350);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("requires resting on an event first when holding to pick up is on", () => {
    const { mouse, event, onDrag } = setup({ longPressDrag: true });

    mouse("pointerDown", 180, 300, event);
    mouse("pointerMove", 200, 340, event);
    vi.advanceTimersByTime(CALENDAR_GESTURE.holdMs);
    mouse("pointerUp", 200, 340, event);
    expect(onDrag).not.toHaveBeenCalled();

    mouse("pointerDown", 180, 300, event);
    vi.advanceTimersByTime(CALENDAR_GESTURE.holdMs);
    mouse("pointerMove", 200, 340, event);
    mouse("pointerUp", 200, 340, event);
    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);
  });

  it("starts a touch drag after a long press", () => {
    const { touch, event, onDrag, onLongPress, onSwipe } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerMove", 240, 380, event);
    touch("pointerUp", 240, 380, event);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "move", "move", "end"]);

    expect(onDrag).toHaveBeenLastCalledWith("end", {
      kind: "move",
      eventId: "event-1",
      sourceDate: "2026-12-05",
      origin: { x: 180, y: 300 },
      position: { x: 240, y: 380 },
    });

    expect(onLongPress).not.toHaveBeenCalled();
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("preserves the event menu for a stationary long press", () => {
    const { touch, event, onLongPress, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerUp", 180, 300, event);

    expect(onLongPress).toHaveBeenCalledExactlyOnceWith(event, 300, 180);

    expect(onDrag).not.toHaveBeenCalled();
  });

  it("does not drag an event before the long press threshold", () => {
    const { touch, event, onDrag, onLongPress } = setup();

    touch("pointerDown", 180, 300, event);
    touch("pointerMove", 180, 340, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerUp", 180, 340, event);

    expect(onDrag).not.toHaveBeenCalled();
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("cancels a drag without committing on pointer cancel", () => {
    const { touch, event, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerCancel", 180, 340, event);
    touch("pointerUp", 180, 340, event);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });

  it("cancels a desktop drag on Escape", () => {
    const { mouse, onDrag } = setup();

    mouse("pointerDown", 180, 300);
    mouse("pointerMove", 180, 340);

    fireEvent.keyDown(window, { key: "Escape" });

    mouse("pointerUp", 180, 340);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });

  it("cancels an active drag when a second finger touches", () => {
    const { touch, event, onDrag } = setup();

    touch("pointerDown", 180, 300, event);

    vi.advanceTimersByTime(LONG_PRESS_MS);

    touch("pointerMove", 180, 340, event);
    touch("pointerDown", 220, 340, event, 2);

    touch("pointerUp", 180, 340, event);
    touch("pointerUp", 220, 340, event, 2);

    expect(onDrag.mock.calls.map(([phase]) => phase)).toEqual(["start", "cancel"]);
  });
});

describe("edge paging during manipulation", () => {
  function drag(x: number) {
    const setupResult = setup();

    setupResult.mouse("pointerDown", 500, 100);
    setupResult.mouse("pointerMove", 510, 100);
    setupResult.mouse("pointerMove", x, 100);

    return setupResult;
  }

  it("pages after the dwell delay, once per repeat interval", () => {
    const { onSwipe, onDrag } = drag(995);

    expect(onDrag).toHaveBeenCalledWith("start", expect.anything());
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs - 1);
    expect(onSwipe).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(1);

    vi.advanceTimersByTime(EDGE_PAGING.repeatMs);
    expect(onSwipe).toHaveBeenCalledTimes(2);
  });

  it("pages toward the previous period at the left edge", () => {
    const { onSwipe } = drag(5);

    vi.advanceTimersByTime(EDGE_PAGING.dwellMs);

    expect(onSwipe).toHaveBeenCalledExactlyOnceWith(-1);
  });

  it("cancels the pending page when the pointer leaves the zone", () => {
    const { onSwipe, mouse } = drag(995);

    vi.advanceTimersByTime(EDGE_PAGING.dwellMs - 50);
    mouse("pointerMove", 500, 100);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs * 3);

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("keeps the manipulation alive across a page and re-evaluates it", () => {
    const { onSwipe, onDrag } = drag(995);
    const before = onDrag.mock.calls.length;

    vi.advanceTimersByTime(EDGE_PAGING.dwellMs);

    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onDrag.mock.calls.length).toBeGreaterThan(before);
    expect(onDrag).not.toHaveBeenCalledWith("cancel", expect.anything());
  });

  it("stops paging on release and on Escape", () => {
    const first = drag(995);

    vi.advanceTimersByTime(EDGE_PAGING.dwellMs);
    first.mouse("pointerUp", 995, 100);
    vi.advanceTimersByTime(EDGE_PAGING.repeatMs * 4);
    expect(first.onSwipe).toHaveBeenCalledTimes(1);
    expect(first.onDrag).toHaveBeenCalledWith("end", expect.anything());

    const second = drag(995);

    fireEvent.keyDown(window, { key: "Escape" });
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs * 4);
    expect(second.onSwipe).not.toHaveBeenCalled();
    expect(second.onDrag).toHaveBeenCalledWith("cancel", expect.anything());
  });

  it("does not page while hovering or before the drag is established", () => {
    const { onSwipe, mouse } = setup();

    mouse("pointerMove", 995, 100);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs * 2);
    expect(onSwipe).not.toHaveBeenCalled();

    mouse("pointerDown", 995, 100);
    mouse("pointerMove", 997, 100);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs * 2);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

it("does not start a drag from a Control-click on macOS", () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  const { event, onDrag } = setup();
  const init = { pointerType: "mouse", pointerId: 1, button: 0, ctrlKey: true };

  fireEvent.pointerDown(event, { ...init, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(event, { ...init, clientX: 160, clientY: 160 });
  fireEvent.pointerUp(event, { ...init, clientX: 160, clientY: 160 });

  expect(onDrag).not.toHaveBeenCalled();
});
