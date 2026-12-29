// @vitest-environment jsdom
import { cleanup, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EDGE_PAGING } from "../utils/calendarEdgePaging";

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
