import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { createFrameScheduler } from "../../../../shared/frameScheduler";
import { MEASURE_TOLERANCE, useTimelineHeights } from "./useTimelineHeights";
import { findVisibleItems, layoutTimelineItems } from "./timelineLayout";
import type { TimelineItem } from "./timelineLayout";

const OVERSCAN = 400;
const QUANTUM = 100;
const SCROLL_MARGIN = 8;

interface ScrollAnchor {
  key: string;
  offset: number;
}

function findScrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);

    if (overflowY === "auto" || overflowY === "scroll") return node;
  }

  return null;
}

export function useTimelineWindow(items: readonly TimelineItem[], selectedKey: string | null) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const anchor = useRef<ScrollAnchor | null>(null);
  const lastFocus = useRef<{ key: string; index: number } | null>(null);
  const [viewport, setViewport] = useState(() => ({ top: 0, bottom: window.innerHeight }));
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const indices = useMemo(() => new Map(items.map((item, index) => [item.key, index])), [items]);
  const { heights, observe } = useTimelineHeights(indices);
  const layout = useMemo(() => layoutTimelineItems(items, heights), [items, heights]);
  const latest = useRef({ items, layout });

  useLayoutEffect(() => {
    latest.current = { items, layout };
  });

  useLayoutEffect(() => {
    const container = containerRef.current;
    const scroll = container ? findScrollParent(container) : null;

    scrollRef.current = scroll;

    if (!container || !scroll) return;

    const update = () => {
      const offset = container.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      const visibleTop = -offset;
      const top = Math.floor((visibleTop - OVERSCAN) / QUANTUM) * QUANTUM;
      const bottom = Math.ceil((visibleTop + scroll.clientHeight + OVERSCAN) / QUANTUM) * QUANTUM;
      const { items: current, layout: positions } = latest.current;
      const first = findVisibleItems(positions, visibleTop, visibleTop + 1).start;

      anchor.current = current[first]
        ? { key: current[first].key, offset: positions.offsets[first] }
        : null;
      setViewport((previous) =>
        previous.top === top && previous.bottom === bottom ? previous : { top, bottom },
      );
    };

    const { schedule, cancel } = createFrameScheduler(update);
    const observer = new ResizeObserver(schedule);

    update();
    scroll.addEventListener("scroll", schedule, { passive: true });
    observer.observe(scroll);
    observer.observe(container);

    return () => {
      cancel();
      scroll.removeEventListener("scroll", schedule);
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const current = anchor.current;
    const index = current ? indices.get(current.key) : undefined;

    if (!scroll || !current || index === undefined) return;

    const shift = layout.offsets[index] - current.offset;

    if (Math.abs(shift) > MEASURE_TOLERANCE) {
      scroll.scrollTop += shift;
      current.offset = layout.offsets[index];
    }
  }, [layout, indices]);

  const rendered = useMemo(() => {
    const { start, end } = findVisibleItems(layout, viewport.top, viewport.bottom);
    const set = new Set<number>();

    for (let index = start; index < end; index += 1) set.add(index);

    for (const key of [focusedKey, selectedKey]) {
      const index = key === null ? undefined : indices.get(key);

      if (index !== undefined) set.add(index);
    }

    return [...set].sort((a, b) => a - b);
  }, [layout, viewport, focusedKey, selectedKey, indices]);

  useEffect(() => {
    if (pendingFocus.current === null || pendingFocus.current !== focusedKey) return;

    const target = containerRef.current?.querySelector<HTMLElement>(
      `[data-timeline-event="${CSS.escape(pendingFocus.current)}"]`,
    );

    if (target) {
      pendingFocus.current = null;
      target.focus({ preventScroll: true });
    }
  }, [focusedKey, rendered]);

  const focusItem = useCallback(
    (index: number) => {
      const container = containerRef.current;
      const scroll = scrollRef.current;
      const item = items[index];

      if (!container || !scroll || !item) return;

      const origin =
        container.getBoundingClientRect().top -
        scroll.getBoundingClientRect().top +
        scroll.scrollTop;
      const rowTop = origin + layout.offsets[index];
      const rowBottom = origin + layout.offsets[index + 1] - item.gap;

      if (rowTop < scroll.scrollTop) scroll.scrollTop = rowTop - SCROLL_MARGIN;
      else if (rowBottom > scroll.scrollTop + scroll.clientHeight)
        scroll.scrollTop = rowBottom - scroll.clientHeight + SCROLL_MARGIN;

      pendingFocus.current = item.key;
      setFocusedKey(item.key);
    },
    [items, layout],
  );

  const rememberFocus = useCallback(
    (key: string | null, keep = false) => {
      if (key !== null) lastFocus.current = { key, index: indices.get(key) ?? 0 };
      else if (!keep) lastFocus.current = null;

      setFocusedKey(key);
    },
    [indices],
  );

  useEffect(() => {
    const remembered = lastFocus.current;

    if (!remembered || indices.has(remembered.key)) return;
    if (document.activeElement && document.activeElement !== document.body) return;

    lastFocus.current = null;

    const events = items.flatMap((item, index) => (item.kind === "event" ? [index] : []));

    if (!events.length) return;

    focusItem(events.find((index) => index >= remembered.index) ?? events[events.length - 1]);
  }, [items, indices, focusItem]);

  return { containerRef, layout, rendered, observe, focusedKey, rememberFocus, focusItem, indices };
}
