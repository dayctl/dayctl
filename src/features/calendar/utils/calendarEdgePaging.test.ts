// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EDGE_PAGING, createEdgePager, getEdgeDirection } from "./calendarEdgePaging";

const bounds = { left: 100, right: 900 };

describe("getEdgeDirection", () => {
  it("covers the hour labels and the start of the first day", () => {
    const withLabels = { left: 256, right: 1440, contentLeft: 312 };
    expect(getEdgeDirection(264, withLabels)).toBe(-1);
    expect(getEdgeDirection(322, withLabels)).toBe(-1);
    expect(getEdgeDirection(353, withLabels)).toBe(0);
    expect(getEdgeDirection(200, withLabels)).toBe(0);
  });

  it("detects the left and right zones only", () => {
    expect(getEdgeDirection(100 + EDGE_PAGING.zone, bounds)).toBe(-1);
    expect(getEdgeDirection(101 + EDGE_PAGING.zone, bounds)).toBe(0);
    expect(getEdgeDirection(900 - EDGE_PAGING.zone, bounds)).toBe(1);
    expect(getEdgeDirection(500, bounds)).toBe(0);
  });
});

describe("createEdgePager", () => {
  const pages: (-1 | 1)[] = [];
  const finishers: (() => void)[] = [];

  function create() {
    return createEdgePager({
      getBounds: () => bounds,
      page: (direction, done) => {
        pages.push(direction);
        finishers.push(done);
      },
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    pages.length = 0;
    finishers.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("pages after the dwell delay and repeats once each transition ends", () => {
    const pager = create();

    pager.update(110);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs - 1);
    expect(pages).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(pages).toEqual([-1]);

    vi.advanceTimersByTime(EDGE_PAGING.repeatMs * 3);
    expect(pages).toEqual([-1]);

    finishers[0]();
    vi.advanceTimersByTime(EDGE_PAGING.repeatMs);
    expect(pages).toEqual([-1, -1]);
  });

  it("cancels a pending dwell when the pointer leaves the zone", () => {
    const pager = create();

    pager.update(890);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs - 10);
    pager.update(500);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs * 2);

    expect(pages).toEqual([]);
  });

  it("switches direction without keeping the old timer", () => {
    const pager = create();

    pager.update(110);
    pager.update(890);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs);

    expect(pages).toEqual([1]);
  });

  it("stops all pending work and does not repeat after stop", () => {
    const pager = create();

    pager.update(110);
    vi.advanceTimersByTime(EDGE_PAGING.dwellMs);
    pager.stop();
    finishers[0]();
    vi.advanceTimersByTime(EDGE_PAGING.repeatMs * 5);

    expect(pages).toEqual([-1]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
