export const EDGE_PAGING = {
  zone: 40,
  dwellMs: 350,
  repeatMs: 700,
  dayRepeatMs: 320,
} as const;

interface EdgeBounds {
  left: number;
  right: number;
  contentLeft?: number;
}

interface EdgePagerOptions {
  getBounds: () => EdgeBounds;
  page: (direction: -1 | 1, done: (repeatMs?: number) => void) => void;
}

export function getEdgeDirection(
  x: number,
  { left, right, contentLeft = left }: EdgeBounds,
  viewportWidth = window.innerWidth,
): -1 | 0 | 1 {
  const { zone } = EDGE_PAGING;

  if (x <= contentLeft + zone) {
    return left > zone && x < left - zone ? 0 : -1;
  }

  if (x < right - zone) {
    return 0;
  }

  return right < viewportWidth - zone && x > right + zone ? 0 : 1;
}

export function createEdgePager({ getBounds, page }: EdgePagerOptions) {
  let timer: number | undefined;
  let side: -1 | 0 | 1 = 0;
  let paging = false;

  function schedule(delay: number) {
    timer = window.setTimeout(() => {
      if (side === 0) {
        return;
      }

      paging = true;
      page(side, (repeatMs = EDGE_PAGING.repeatMs) => {
        paging = false;

        if (side !== 0) {
          schedule(repeatMs);
        }
      });
    }, delay);
  }

  function update(x: number) {
    const next = getEdgeDirection(x, getBounds());

    if (next === side) {
      return;
    }

    window.clearTimeout(timer);
    side = next;

    if (next !== 0 && !paging) {
      schedule(EDGE_PAGING.dwellMs);
    }
  }

  function stop() {
    window.clearTimeout(timer);
    side = 0;
  }

  return { update, stop };
}

export function readPagerBounds(root: HTMLElement) {
  const { left, right } = root.getBoundingClientRect();
  const content = root.querySelector(".calendar-pager")?.getBoundingClientRect();

  return { left, right, contentLeft: content?.left };
}
