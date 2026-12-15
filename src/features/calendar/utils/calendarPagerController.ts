import { isMotionEnabled } from "../../../shared/motion";
import { getSettleDuration } from "./calendarPagerMotion";
import { createCalendarPagerTracks } from "./calendarPagerTracks";

type SwipeHandler = (direction: -1 | 1, count?: number) => void | boolean;

export function createCalendarPagerController(root: HTMLElement) {
  let timer: number | undefined;
  let frame: number | undefined;
  let pendingPosition: number | null = null;
  let complete: (() => void) | null = null;
  let offset = 0;
  let dragBase = 0;
  let crossedDuringDrag = false;
  let consumedPages = 0;
  const tracks = createCalendarPagerTracks(root);

  function place(position: number, duration = 0) {
    tracks.place(position, duration);
  }

  function getPageWidth() {
    return tracks.getPageWidth();
  }

  function clearFrame() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    pendingPosition = null;
  }

  function flushPosition() {
    const position = pendingPosition;
    clearFrame();
    if (position !== null) place(position);
  }

  function finish() {
    window.clearTimeout(timer);
    timer = undefined;
    flushPosition();

    const pending = complete;
    complete = null;
    pending?.();
  }

  function schedulePlace(x: number) {
    pendingPosition = x;
    if (frame !== undefined) return;

    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (pendingPosition === null) return;
      place(pendingPosition);
      pendingPosition = null;
    });
  }

  function commitSwipe(onSwipe: SwipeHandler, direction: -1 | 1, count?: number) {
    return (count === undefined ? onSwipe(direction) : onSwipe(direction, count)) !== false;
  }

  function settle(from: number, target: number, velocity: number, done: () => void) {
    flushPosition();

    const duration =
      from !== target && isMotionEnabled() ? getSettleDuration(target - from, velocity) : 0;

    complete = done;

    if (!duration) {
      finish();
      return;
    }

    place(from);

    const track = root.querySelector<HTMLElement>("[data-pager-track]");
    if (track) void track.offsetWidth;

    place(target, duration);
    timer = window.setTimeout(finish, duration);
  }

  function drag(dx: number, onSwipe?: SwipeHandler) {
    if (consumedPages === 0 && !crossedDuringDrag) dragBase = offset;

    const width = getPageWidth();
    const total = dragBase + dx;
    const targetPages = width && onSwipe ? Math.trunc(total / width) : 0;
    const crossed = targetPages - consumedPages;

    consumedPages = targetPages;

    if (crossed && onSwipe) {
      if (!commitSwipe(onSwipe, crossed < 0 ? 1 : -1, Math.abs(crossed))) {
        consumedPages = 0;
        crossedDuringDrag = false;
        dragBase = offset;
        schedulePlace(offset);
        return;
      }

      clearFrame();
      offset = total - targetPages * width;
      crossedDuringDrag = true;
      place(offset);
      return;
    }

    schedulePlace(total - targetPages * width);
  }

  function release(dx: number, velocity: number, onSwipe: SwipeHandler, snap = true) {
    const width = getPageWidth();
    const total = dragBase + dx - consumedPages * width;
    const count = width && snap ? Math.round(Math.abs(total) / width) : 0;
    const direction = count ? (total < 0 ? 1 : -1) : 0;

    consumedPages = 0;
    crossedDuringDrag = false;

    if (!snap) {
      clearFrame();
      offset = total;
      dragBase = total;
      place(total);
      return;
    }

    const target = direction ? -direction * width : 0;
    offset = 0;
    dragBase = 0;

    settle(total, target, velocity, () => {
      if (direction) commitSwipe(onSwipe, direction, count);
      place(0);
    });
  }

  function slide(direction: -1 | 1, onSwipe: SwipeHandler, done: () => void) {
    finish();

    const width = getPageWidth();
    const target = offset - direction * width;

    settle(offset, target, 0, () => {
      commitSwipe(onSwipe, direction);
      offset = target + direction * width;
      dragBase = offset;
      place(offset);
      done();
    });
  }

  function reset() {
    window.clearTimeout(timer);
    timer = undefined;
    clearFrame();
    complete = null;
    offset = 0;
    dragBase = 0;
    consumedPages = 0;
    crossedDuringDrag = false;
    place(0);
  }

  function cancelDrag() {
    consumedPages = 0;
    if (!crossedDuringDrag) offset = dragBase;
    dragBase = offset;
    crossedDuringDrag = false;
    clearFrame();
    place(offset);
  }

  function dispose() {
    reset();
    tracks.dispose();
  }

  return { drag, release, slide, finish, reset, cancelDrag, dispose };
}
