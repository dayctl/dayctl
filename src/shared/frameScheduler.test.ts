import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createFrameScheduler } from "./frameScheduler";

let frames: Map<number, FrameRequestCallback>;
let next: number;

beforeEach(() => {
  frames = new Map();
  next = 1;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(next, callback);

    return next++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => vi.unstubAllGlobals());

const flush = () => {
  const pending = [...frames.values()];

  frames.clear();
  pending.forEach((callback) => callback(0));
};

it("runs once per frame however often it is scheduled", () => {
  const callback = vi.fn();
  const scheduler = createFrameScheduler(callback);

  scheduler.schedule();
  scheduler.schedule();
  scheduler.schedule();
  expect(frames.size).toBe(1);

  flush();
  expect(callback).toHaveBeenCalledTimes(1);

  scheduler.schedule();
  expect(frames.size).toBe(1);
});

it("does not run after cancel", () => {
  const callback = vi.fn();
  const scheduler = createFrameScheduler(callback);

  scheduler.schedule();
  scheduler.cancel();
  flush();

  expect(callback).not.toHaveBeenCalled();
  expect(frames.size).toBe(0);
});
