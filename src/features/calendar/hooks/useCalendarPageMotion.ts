import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { playMotion } from "../../../shared/motion";
import type { CalendarView } from "../calendar.types";

const OFFSET_PX = 12;

export function useCalendarPageMotion(
  rootRef: RefObject<HTMLElement | null>,
  view: CalendarView,
  anchorDate: Date,
  alignmentRevision: number,
) {
  const previous = useRef({ view, page: "", alignmentRevision });

  useLayoutEffect(() => {
    const pages = [
      ...(rootRef.current?.querySelectorAll<HTMLElement>("[data-pager-current]") ?? []),
    ];
    const page = pages[0]?.dataset.pagerDate ?? "";
    const last = previous.current;
    previous.current = { view, page, alignmentRevision };

    if (!last.page || last.alignmentRevision === alignmentRevision) return;
    if (last.view === view && last.page === page) return;

    const offset = last.view === view ? (page > last.page ? OFFSET_PX : -OFFSET_PX) : 0;
    const animations = pages.map((element) =>
      playMotion(element, [{ opacity: 0, translate: `${offset}px 0` }, {}], "navigation", "enter"),
    );

    return () => animations.forEach((animation) => animation?.cancel());
  }, [rootRef, view, anchorDate, alignmentRevision]);
}
