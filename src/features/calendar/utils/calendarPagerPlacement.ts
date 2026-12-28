export type SwipeHandler = (direction: -1 | 1, count?: number) => void | boolean;

export function commitSwipe(onSwipe: SwipeHandler, direction: -1 | 1, count?: number) {
  return (count === undefined ? onSwipe(direction) : onSwipe(direction, count)) !== false;
}

export function createFramePlacement(place: (position: number) => void) {
  let frame: number | undefined;
  let pending: number | null = null;

  function clear() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    pending = null;
  }

  function flush() {
    const position = pending;
    clear();
    if (position !== null) place(position);
  }

  function schedule(position: number) {
    pending = position;
    frame ??= requestAnimationFrame(flush);
  }

  return { clear, flush, schedule };
}
