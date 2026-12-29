// @vitest-environment jsdom
import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCalendarGestures } from "./useCalendarGestures";

import { setup } from "./useCalendarGestures.testSupport";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.runAllTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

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
});
