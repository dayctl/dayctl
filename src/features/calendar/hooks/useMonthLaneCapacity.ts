import { useLayoutEffect, useState } from "react";
import type { RefObject } from "react";

import { getMonthLaneCapacity, MONTH_DEFAULT_EVENT_LANES } from "../utils/monthWeekLayout";

export function useMonthLaneCapacity(grid: RefObject<HTMLElement | null>, periodKey: string) {
  const [lanes, setLanes] = useState(MONTH_DEFAULT_EVENT_LANES);

  useLayoutEffect(() => {
    const element = grid.current;
    const layer = element?.querySelector<HTMLElement>(".month-view__event-layer");
    const moreRow = element?.querySelector<HTMLElement>(".month-view__more-row");

    if (!element || !layer || typeof ResizeObserver === "undefined") return;

    function measure() {
      const style = getComputedStyle(layer!);
      const lane = parseFloat(style.gridTemplateRows);
      const height = layer!.parentElement?.clientHeight;
      const moreRowHeight = moreRow?.getBoundingClientRect().height ?? 0;

      if (!lane || !height) return;

      setLanes(
        getMonthLaneCapacity(
          height,
          layer!.offsetTop,
          lane,
          parseFloat(style.rowGap) || 0,
          moreRowHeight,
        ),
      );
    }

    const observer = new ResizeObserver(measure);

    observer.observe(element);
    observer.observe(layer);
    if (moreRow) observer.observe(moreRow);
    measure();

    return () => observer.disconnect();
  }, [grid, periodKey]);

  return lanes;
}
