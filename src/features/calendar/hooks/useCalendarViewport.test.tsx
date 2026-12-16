import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useCalendarViewport } from "./useCalendarViewport";

const getCalendarVisibleRange = vi.hoisted(() => vi.fn());

vi.mock("../utils/calendarViewport", () => ({ getCalendarVisibleRange }));

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
const requestFrame = vi.fn();

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  requestFrame.mockReset();
  requestFrame.mockImplementation((callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback);

    return nextFrame++;
  });
  getCalendarVisibleRange.mockReset();
  getCalendarVisibleRange.mockReturnValue({ referenceDate: new Date(2026, 0, 1) });
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const root = document.createElement("div");
  const setVisibleRange = vi.fn();
  const hook = renderHook(() =>
    useCalendarViewport({ rootRef: { current: root }, view: "week", setVisibleRange }),
  );

  return { root, setVisibleRange, ...hook };
}

const flush = () => {
  const pending = [...frames.values()];

  frames.clear();
  pending.forEach((callback) => callback(0));
};

it("reads the range once per frame however many notifications arrive", () => {
  const { root, setVisibleRange } = setup();

  expect(setVisibleRange).toHaveBeenCalledTimes(1);

  for (let index = 0; index < 5; index += 1) {
    root.dispatchEvent(new Event("calendar:viewportchange"));
    root.dispatchEvent(new Event("calendar:pagerstructurechange"));
    window.dispatchEvent(new Event("resize"));
  }

  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(getCalendarVisibleRange).toHaveBeenCalledTimes(1);

  flush();
  expect(getCalendarVisibleRange).toHaveBeenCalledTimes(2);
  expect(setVisibleRange).toHaveBeenCalledTimes(2);

  root.dispatchEvent(new Event("calendar:viewportchange"));
  expect(requestFrame).toHaveBeenCalledTimes(2);
});

it("cancels the pending frame and stops listening on unmount", () => {
  const { root, setVisibleRange, unmount } = setup();

  root.dispatchEvent(new Event("calendar:viewportchange"));
  unmount();

  expect(frames.size).toBe(0);

  root.dispatchEvent(new Event("calendar:viewportchange"));
  expect(requestFrame).toHaveBeenCalledTimes(1);
  expect(setVisibleRange).toHaveBeenCalledTimes(1);
});
