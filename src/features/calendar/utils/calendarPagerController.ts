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
  let aligning = false;
  const tracks = createCalendarPagerTracks(root, (previous, width) => {
    if (!offset || timer !== undefined) return;

    offset *= width / previous;
    dragBase = offset;
    place(offset);
  });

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
    aligning = false;
    flushPosition();

    const pending = complete;
    complete = null;
    pending?.();
  }

  function interrupt() {
    if (!aligning || timer === undefined) return finish();

    const position = tracks.getPosition();

    window.clearTimeout(timer);
    timer = undefined;
    aligning = false;
    complete = null;
    offset = position;
    dragBase = position;
    place(position);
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
      const columns = tracks.getColumnCount();
      const column = columns ? width / columns : 0;
      const steps = column ? Math.round(total / column) : 0;
      const aligned = column ? steps * column : total;
      const crossed = columns > 0 && Math.abs(steps) >= columns;

      settle(total, aligned, velocity, () => {
        offset = crossed ? 0 : column ? (steps * getPageWidth()) / columns : aligned;
        dragBase = offset;
        if (crossed) commitSwipe(onSwipe, steps < 0 ? 1 : -1);
        place(offset);
      });
      aligning = timer !== undefined;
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

  function slide(
    direction: -1 | 1,
    byDay: boolean,
    commit: () => void,
    done: (steppedByDay: boolean) => void,
  ) {
    finish();

    const width = getPageWidth();
    const columns = byDay && tracks.hasDayColumns() ? tracks.getColumnCount() : 1;
    const target = offset - (direction * width) / columns;
    const crossed = Math.abs(target) >= width - 1;

    tracks.reveal(direction);
    settle(offset, target, 0, () => {
      offset = crossed ? target + direction * width : target;
      if (Math.abs(offset) < 1) offset = 0;
      dragBase = offset;
      place(offset);
      if (crossed) commit();
      tracks.settle();
      done(columns > 1);
    });
  }

  function reset() {
    window.clearTimeout(timer);
    timer = undefined;
    aligning = false;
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

  return { drag, release, slide, finish, interrupt, reset, cancelDrag, dispose };
}
