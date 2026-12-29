// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { createCalendarPagerController } from "./calendarPagerController";

function createRoot() {
  const root = document.createElement("div");
  const track = document.createElement("div");

  track.setAttribute("data-pager-track", "");
  Object.defineProperty(track, "clientWidth", { value: 900 });
  root.append(track);

  return { root, track };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("createCalendarPagerController", () => {
  it("snaps the viewport after a completed period", () => {
    vi.useFakeTimers();
    const { root, track } = createRoot();
    const pager = createCalendarPagerController(root);
    const onSwipe = vi.fn();

    pager.release(-320, -1, onSwipe);
    expect(track.style.transform).toBe("translate3d(-300px, 0px, 0px)");
    expect(onSwipe).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);

    expect(onSwipe.mock.calls).toEqual([[1, 1]]);
    expect(track.style.transform).toBe("");
  });

  it("pages at once when motion is off, without waiting for a timer", () => {
    vi.useFakeTimers();
    document.documentElement.dataset.motion = "off";
    const { root } = createRoot();
    const onSwipe = vi.fn();

    createCalendarPagerController(root).release(-320, -1, onSwipe);

    expect(onSwipe.mock.calls).toEqual([[1, 1]]);
    delete document.documentElement.dataset.motion;
  });

  it("retains partial displacement when period snapping is disabled", () => {
    vi.useFakeTimers();
    const { root, track } = createRoot();
    const pager = createCalendarPagerController(root);
    const onSwipe = vi.fn();

    pager.release(-120, -1, onSwipe, false);
    vi.advanceTimersByTime(16);

    expect(track.style.transform).toBe("translate3d(-120px, 0px, 0px)");
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("settles free scrolling of a timed view on a whole day", () => {
    vi.useFakeTimers();
    const { root, track } = createRoot();
    const page = document.createElement("div");
    const pager = createCalendarPagerController(root);
    const onSwipe = vi.fn();

    page.dataset.pagerCurrent = "";
    page.dataset.pagerColumns = "5";
    root.append(page);

    pager.release(-140, -1, onSwipe, false);
    vi.advanceTimersByTime(400);
    expect(track.style.transform).toBe("translate3d(-120px, 0px, 0px)");
    expect(onSwipe).not.toHaveBeenCalled();

    pager.release(-170, -1, onSwipe, false);
    vi.advanceTimersByTime(400);
    expect(onSwipe.mock.calls).toEqual([[1]]);
    expect(track.style.transform).toBe("");
  });

  it("drops a pending transition on reset", () => {
    vi.useFakeTimers();
    const pager = createCalendarPagerController(createRoot().root);
    const onSwipe = vi.fn();

    pager.release(200, 1, onSwipe);
    pager.reset();
    vi.runAllTimers();

    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("rebases as cumulative drag crosses each period and preserves the pointer displacement on reversal", async () => {
    const { root, track } = createRoot();
    const pager = createCalendarPagerController(root);
    const onSwipe = vi.fn();
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    pager.drag(-330, onSwipe);
    await frame();
    expect(onSwipe.mock.calls).toEqual([[1, 1]]);
    expect(track.style.transform).toBe("translate3d(-30px, 0px, 0px)");
    pager.drag(-640, onSwipe);
    await frame();
    expect(onSwipe.mock.calls).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(track.style.transform).toBe("translate3d(-40px, 0px, 0px)");
    pager.drag(-280, onSwipe);
    await frame();
    expect(onSwipe.mock.calls).toEqual([
      [1, 1],
      [1, 1],
      [-1, 2],
    ]);
    expect(track.style.transform).toBe("translate3d(-280px, 0px, 0px)");
  });

  it("does not recommit crossed pages when a gesture is cancelled", async () => {
    const { root, track } = createRoot();
    const pager = createCalendarPagerController(root);
    const onSwipe = vi.fn();
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    pager.drag(-330, onSwipe);
    await frame();
    pager.cancelDrag();

    expect(onSwipe.mock.calls).toEqual([[1, 1]]);
    expect(track.style.transform).toBe("translate3d(-30px, 0px, 0px)");
  });

  it("returns to the committed page when navigation becomes unavailable at a boundary", async () => {
    const { root, track } = createRoot();
    const pager = createCalendarPagerController(root);
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const onSwipe = vi.fn(() => false);

    pager.drag(-330, onSwipe);
    await frame();

    expect(onSwipe).toHaveBeenCalledOnce();
    expect(track.style.transform).toBe("");
  });

  it("slides by one page, or by one day until the page boundary is reached", () => {
    vi.useFakeTimers();
    document.documentElement.dataset.motion = "off";
    const { root, track } = createRoot();
    const page = document.createElement("div");
    Object.assign(page.dataset, { pagerCurrent: "", pagerColumns: "3", pagerDayCount: "3" });
    root.append(page);
    const pager = createCalendarPagerController(root);
    const commit = vi.fn();
    const done = vi.fn();

    pager.slide(1, false, commit, done);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenLastCalledWith(false);
    expect(track.style.transform).toBe("");

    pager.slide(1, true, commit, done);
    pager.slide(1, true, commit, done);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenLastCalledWith(true);
    expect(track.style.transform).toBe("translate3d(-200px, 0px, 0px)");

    pager.slide(1, true, commit, done);
    expect(commit).toHaveBeenCalledTimes(2);
    expect(track.style.transform).toBe("");
    delete document.documentElement.dataset.motion;
  });
});
