import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { CalendarPeriodPage } from "../../utils/calendarPeriod";
import { dispatchPagerTrackChange, PAGER_STRUCTURE_CHANGE } from "../../utils/calendarPagerTracks";
import "./CalendarPager.css";

interface CalendarPagerProps {
  pages: readonly CalendarPeriodPage[];
  className?: string;
  children: (page: CalendarPeriodPage, index: number) => ReactNode;
}

function setPageVisibility(page: HTMLElement, visible: boolean) {
  const hidden = !visible;

  if (page.inert !== hidden) {
    page.inert = hidden;
  }

  if (page.hasAttribute("inert") !== hidden) {
    page.toggleAttribute("inert", hidden);
  }

  if (page.hasAttribute("aria-hidden") !== hidden) {
    if (hidden) page.setAttribute("aria-hidden", "true");
    else page.removeAttribute("aria-hidden");
  }

  const value = String(visible);

  if (page.dataset.pagerVisible !== value) {
    page.dataset.pagerVisible = value;
  }
}

export function CalendarPager({ pages, className = "", children }: CalendarPagerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const observedRef = useRef(new Set<HTMLElement>());
  const recomputeRef = useRef<() => void>(() => {});
  const pageKeys = pages
    .map((page) => `${page.key}:${page.firstDate}:${page.dayCount}:${page.columnCount}`)
    .join("|");

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!root || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const page = entry.target as HTMLElement;

          if (!observedRef.current.has(page)) continue;

          setPageVisibility(page, entry.isIntersecting && entry.intersectionRatio > 0);
        }
      },
      { root, threshold: 0 },
    );

    observerRef.current = observer;

    return () => {
      observer.disconnect();
      observerRef.current = null;
      observedRef.current.clear();
    };
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const track = root?.querySelector<HTMLElement>("[data-pager-track]");
    if (!root || !track) return;

    dispatchPagerTrackChange(root, track, true);
    return () => dispatchPagerTrackChange(root, track, false);
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    function recompute() {
      const observer = observerRef.current;
      const next = new Set(root!.querySelectorAll<HTMLElement>("[data-pager-page]"));

      for (const page of observedRef.current) {
        if (!next.has(page)) {
          observer?.unobserve(page);
        }
      }

      const bounds = root!.getBoundingClientRect();
      const hasViewportGeometry = bounds.width > 0;

      for (const page of next) {
        if (!observedRef.current.has(page)) {
          observer?.observe(page);
        }

        const rect = page.getBoundingClientRect();
        setPageVisibility(
          page,
          hasViewportGeometry
            ? rect.right > bounds.left && rect.left < bounds.right
            : page.hasAttribute("data-pager-current"),
        );
      }

      observedRef.current = next;
    }

    recomputeRef.current = recompute;
    recompute();
    root.dispatchEvent(new Event(PAGER_STRUCTURE_CHANGE, { bubbles: true }));
  }, [pageKeys]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    function onTransitionEnd(event: TransitionEvent) {
      if (event.propertyName === "transform") recomputeRef.current();
    }

    root.addEventListener("transitionend", onTransitionEnd);
    return () => root.removeEventListener("transitionend", onTransitionEnd);
  }, []);

  return (
    <div ref={rootRef} className={`calendar-pager ${className}`}>
      <div className="calendar-pager__track" data-pager-track>
        {pages.map((page, index) => (
          <div
            key={page.key}
            className="calendar-pager__page"
            data-pager-page
            data-pager-date={page.key}
            data-pager-first-date={page.firstDate}
            data-pager-day-count={page.dayCount}
            data-pager-columns={page.columnCount}
            data-pager-current={page.offset === 0 || undefined}
          >
            {children(page, index)}
          </div>
        ))}
      </div>
    </div>
  );
}
